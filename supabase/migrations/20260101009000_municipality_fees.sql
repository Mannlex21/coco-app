-- Alcance por municipio 3/4: TARIFA ENTRE MUNICIPIOS (la fija el admin mientras no hay mapas).
--
--  * municipality_fees: recargo por PAREJA de municipios (clave "Estado|Municipio"), simétrica: se guarda una sola
--    vez con municipality_a < municipality_b. Mismo municipio = recargo 0 (no se guarda).
--  * municipality_surcharge(a, b): 0 si es el mismo municipio o falta alguno; NULL si la pareja no tiene tarifa.
--  * delivery_pricing: con repartidor de la plataforma (modo 'independent' o 'both') la tarifa es
--      base + distancia (km, hoy 0 sin mapas) + recargo entre el municipio del negocio y el de la dirección de entrega.
--    El recargo entra en el envío y en la parte del repartidor (driver_fee). Modo 'own' no lleva recargo (4/4).
--    Pareja sin tarifa en un municipio que el negocio sí atiende: «Envío no disponible a tu municipio por ahora».
--    Cuando haya mapas, el término por km ya está en la misma fórmula: se puede complementar o reemplazar el recargo
--    sin tocar a quien llama.
--  * delivery_quote (cliente) recibe p_address_id y usa la misma función; devuelve el recargo y, si no hay envío,
--    el motivo en `unavailable` en vez de fallar.
--  * Admin: app_admin_municipality_fees() lista las parejas entre los municipios del sistema (alcance de negocios y
--    de repartidores) y app_admin_set_municipality_fee() fija o quita el monto (0..1000), con registro en admin_log.
--  * Datos: cada negocio con repartidor de la plataforma recibe recargo $15 entre su municipio y los que ya atiende,
--    para que sus pedidos actuales sigan funcionando.
--
-- Reversible: borrar municipality_fees y las funciones nuevas; restaurar delivery_pricing (7500, firma de 4
-- argumentos), delivery_quote y orders_price (4500) y order_items_resync_total (5100).

-- ---------- Tabla ----------
CREATE TABLE IF NOT EXISTS public.municipality_fees (
  municipality_a text NOT NULL REFERENCES public.mx_municipalities(key),
  municipality_b text NOT NULL REFERENCES public.mx_municipalities(key),
  amount numeric(10,2) NOT NULL CONSTRAINT municipality_fees_amount_check CHECK (amount >= 0 AND amount <= 1000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  PRIMARY KEY (municipality_a, municipality_b),
  CONSTRAINT municipality_fees_order_check CHECK (municipality_a < municipality_b)
);
CREATE INDEX IF NOT EXISTS municipality_fees_b_idx ON public.municipality_fees (municipality_b);
-- Sin políticas: solo se lee/escribe por las funciones de abajo.
ALTER TABLE public.municipality_fees ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.municipality_surcharge(p_a text, p_b text) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN p_a IS NULL OR p_b IS NULL OR p_a = p_b THEN 0::numeric
    ELSE (SELECT f.amount FROM public.municipality_fees f
          WHERE f.municipality_a = least(p_a, p_b) AND f.municipality_b = greatest(p_a, p_b)) END
$$;
REVOKE ALL ON FUNCTION public.municipality_surcharge(text, text) FROM PUBLIC, anon, authenticated;

-- ---------- Precio del envío ----------
DROP FUNCTION IF EXISTS public.delivery_quote(uuid, text, numeric, jsonb);
DROP FUNCTION IF EXISTS public.delivery_pricing(uuid, text, numeric, jsonb);

CREATE FUNCTION public.delivery_pricing(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb,
                                        p_dest_key text DEFAULT NULL)
  RETURNS TABLE (delivery_cost numeric, driver_fee numeric, free_shipping boolean, sponsor text, surcharge numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  km numeric;
  fee numeric;
  extra numeric := 0;
BEGIN
  IF p_fulfillment <> 'delivery' THEN
    RETURN QUERY SELECT 0::numeric, 0::numeric, false, NULL::text, 0::numeric;
    RETURN;
  END IF;
  SELECT "deliveryCost" AS own_cost, delivery_mode, free_shipping_min, free_shipping_sponsor, location,
         municipality_key INTO biz
  FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;

  IF biz.delivery_mode = 'own' THEN
    fee := coalesce(biz.own_cost, 0);
  ELSE
    extra := public.municipality_surcharge(biz.municipality_key, p_dest_key);
    IF extra IS NULL THEN
      -- Un municipio que el negocio no atiende lo rechaza orders_scope_check con su propio mensaje.
      IF public.business_serves(p_business, p_dest_key) THEN
        RAISE EXCEPTION 'Envío no disponible a tu municipio por ahora';
      END IF;
      extra := 0;
    END IF;
    km := coalesce(public.geo_distance_km(biz.location, p_dest), 0);
    fee := round(public.platform_setting('delivery_base_fee')
                 + public.platform_setting('delivery_fee_per_km')
                   * greatest(km - public.platform_setting('delivery_included_km'), 0)
                 + extra, 2);
  END IF;

  free_shipping := biz.free_shipping_min IS NOT NULL AND p_subtotal >= biz.free_shipping_min
    -- Opcion A (7500): con repartidor independiente el subtotal debe cubrir su tarifa; si no, el envio se cobra normal.
    AND (biz.delivery_mode = 'own'
         OR public.platform_setting('delivery_free_requires_fee_cover') = 0
         OR p_subtotal >= fee);
  delivery_cost := CASE WHEN free_shipping THEN 0 ELSE fee END;
  -- Con repartidor propio el sueldo es del negocio: nada que reservar para un independiente.
  driver_fee := CASE WHEN biz.delivery_mode = 'own' THEN 0 ELSE fee END;
  sponsor := CASE
    WHEN NOT free_shipping THEN NULL
    WHEN biz.free_shipping_sponsor = 'coco' AND biz.delivery_mode <> 'own'
         AND public.platform_setting('coco_sponsor_enabled') > 0 THEN 'coco'
    ELSE 'business' END;
  surcharge := extra;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION public.delivery_pricing(uuid, text, numeric, jsonb, text) FROM PUBLIC, anon, authenticated;

-- Lo que ve el cliente antes de pedir (la base vuelve a calcularlo al crear el pedido).
CREATE FUNCTION public.delivery_quote(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb DEFAULT NULL,
                                      p_address_id uuid DEFAULT NULL)
  RETURNS TABLE (delivery_cost numeric, free_shipping boolean, surcharge numeric, unavailable text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  dest_key text;
  p record;
BEGIN
  -- Solo una dirección propia cuenta (no revela el municipio de direcciones ajenas).
  SELECT a.municipality_key INTO dest_key FROM public.user_addresses a
  WHERE a.id = p_address_id AND a.user_id = auth.uid();
  BEGIN
    SELECT * INTO p FROM public.delivery_pricing(p_business, p_fulfillment, p_subtotal, p_dest, dest_key);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Envío no disponible a tu municipio por ahora' THEN
      RETURN QUERY SELECT NULL::numeric, false, NULL::numeric, SQLERRM;
      RETURN;
    END IF;
    RAISE;
  END;
  RETURN QUERY SELECT p.delivery_cost, p.free_shipping, p.surcharge, NULL::text;
END $$;
REVOKE ALL ON FUNCTION public.delivery_quote(uuid, text, numeric, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_quote(uuid, text, numeric, jsonb, uuid) TO authenticated;

-- Al crear el pedido. Corre antes que orders_scope_check (orden alfabético): el municipio de entrega se toma aquí
-- de la dirección guardada; la propiedad de la dirección la valida orders_scope_check.
CREATE OR REPLACE FUNCTION public.orders_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  p record;
  dest_key text;
BEGIN
  IF NEW.address_id IS NOT NULL THEN
    SELECT municipality_key INTO dest_key FROM public.user_addresses WHERE id = NEW.address_id;
  END IF;
  SELECT * INTO p FROM public.delivery_pricing(NEW.business_id, NEW.fulfillment, NEW.subtotal, NEW.delivery_location, dest_key);
  NEW.delivery_cost := p.delivery_cost;
  NEW.driver_fee := p.driver_fee;
  NEW.free_shipping := p.free_shipping;
  NEW.shipping_sponsor := p.sponsor;
  NEW.total := NEW.subtotal + NEW.delivery_cost;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_price() FROM PUBLIC, anon, authenticated;

-- Igual que 5100, pero con el municipio de entrega ya fijado en el pedido.
CREATE OR REPLACE FUNCTION public.order_items_resync_total() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v_order uuid;
  ord record;
  p record;
  sub numeric;
  min_order numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  FOR v_order IN SELECT DISTINCT order_id FROM new_rows LOOP
    SELECT business_id, kind, fulfillment, delivery_location, delivery_municipality_key INTO ord
    FROM public.orders WHERE id = v_order;
    IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
      CONTINUE;
    END IF;
    SELECT coalesce(sum(i.quantity * (i.price_at_order
             + (SELECT coalesce(sum((x->>'price')::numeric), 0) FROM jsonb_array_elements(i.selected_modifiers) x))), 0)
      INTO sub
    FROM public.order_items i WHERE i.order_id = v_order;

    SELECT "minOrder" INTO min_order FROM public.businesses WHERE id = ord.business_id;
    IF sub < coalesce(min_order, 0) THEN
      RAISE EXCEPTION 'El pedido mínimo es $%', to_char(min_order, 'FM999990.00');
    END IF;

    SELECT * INTO p FROM public.delivery_pricing(ord.business_id, ord.fulfillment, sub, ord.delivery_location,
                                                 ord.delivery_municipality_key);
    PERFORM set_config('coco.order_items_action', 'on', true);
    UPDATE public.orders
    SET subtotal = sub,
        delivery_cost = p.delivery_cost,
        driver_fee = p.driver_fee,
        free_shipping = p.free_shipping,
        shipping_sponsor = p.sponsor,
        total = sub + p.delivery_cost
    WHERE id = v_order;
    PERFORM set_config('coco.order_items_action', 'off', true);
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.order_items_resync_total() FROM PUBLIC, anon, authenticated;

-- ---------- Administración ----------
-- Parejas entre los municipios del sistema (alcance de negocios y repartidores) más las que ya tienen tarifa.
-- needed = algún negocio con repartidor de la plataforma está en uno y atiende el otro (sin tarifa no puede vender ahí).
CREATE OR REPLACE FUNCTION public.app_admin_municipality_fees()
  RETURNS TABLE (municipality_a text, municipality_b text, amount numeric, updated_at timestamptz, needed boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  WITH keys AS (
    SELECT c.municipality_key AS k FROM public.business_coverage c
    UNION SELECT b.municipality_key FROM public.businesses b WHERE b.municipality_key IS NOT NULL
    UNION SELECT d.municipality_key FROM public.driver_coverage d
  ), pairs AS (
    SELECT x.k AS a, y.k AS b FROM keys x JOIN keys y ON x.k < y.k
    UNION SELECT f.municipality_a, f.municipality_b FROM public.municipality_fees f
  )
  SELECT p.a, p.b, f.amount, f.updated_at,
         EXISTS (SELECT 1 FROM public.businesses b JOIN public.business_coverage c ON c.business_id = b.id
                 WHERE b.delivery_mode <> 'own'
                   AND ((b.municipality_key = p.a AND c.municipality_key = p.b)
                     OR (b.municipality_key = p.b AND c.municipality_key = p.a)))
  FROM pairs p
  LEFT JOIN public.municipality_fees f ON f.municipality_a = p.a AND f.municipality_b = p.b
  ORDER BY p.a, p.b;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_municipality_fees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_municipality_fees() TO authenticated;

-- Fija el recargo de una pareja (en cualquier orden) o lo quita con p_amount NULL.
CREATE OR REPLACE FUNCTION public.app_admin_set_municipality_fee(p_a text, p_b text, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a text := least(p_a, p_b);
  b text := greatest(p_a, p_b);
  old_amount numeric;
BEGIN
  PERFORM public.assert_admin();
  IF a IS NULL OR b IS NULL OR a = b THEN
    RAISE EXCEPTION 'Elige dos municipios distintos';
  END IF;
  IF (SELECT count(*) FROM public.mx_municipalities m WHERE m.key IN (a, b)) <> 2 THEN
    RAISE EXCEPTION 'Municipio no válido';
  END IF;
  IF p_amount IS NOT NULL AND (p_amount < 0 OR p_amount > 1000) THEN
    RAISE EXCEPTION 'El recargo debe estar entre $0 y $1,000';
  END IF;

  SELECT f.amount INTO old_amount FROM public.municipality_fees f
  WHERE f.municipality_a = a AND f.municipality_b = b FOR UPDATE;

  IF p_amount IS NULL THEN
    DELETE FROM public.municipality_fees f WHERE f.municipality_a = a AND f.municipality_b = b;
  ELSE
    INSERT INTO public.municipality_fees AS f (municipality_a, municipality_b, amount, updated_at, updated_by)
    VALUES (a, b, round(p_amount, 2), now(), auth.uid())
    ON CONFLICT (municipality_a, municipality_b) DO UPDATE
      SET amount = EXCLUDED.amount, updated_at = now(), updated_by = auth.uid();
  END IF;

  PERFORM public.admin_log('municipality_fee', 'municipality_pair', a || ' ↔ ' || b,
    jsonb_build_object('from', old_amount, 'to', round(p_amount, 2)));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_municipality_fee(text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_municipality_fee(text, text, numeric) TO authenticated;

-- ---------- Datos ----------
-- Lo que ya se vende entre municipios (negocios QA de CDMX/Mazatlán que atienden Tuxpan) sigue funcionando.
INSERT INTO public.municipality_fees (municipality_a, municipality_b, amount)
SELECT DISTINCT least(b.municipality_key, c.municipality_key), greatest(b.municipality_key, c.municipality_key), 15
FROM public.businesses b
JOIN public.business_coverage c ON c.business_id = b.id
WHERE b.delivery_mode <> 'own' AND b.municipality_key IS NOT NULL AND c.municipality_key <> b.municipality_key
ON CONFLICT DO NOTHING;
