-- =========================================================================================
-- Envio por pareja de zonas, reporte con tiempo y reparto decidido desde el pedido.
--
--  * municipality_fees ahora fija, por pareja de zonas (tambien la misma zona: A = A), el ENVIO completo:
--      - fee_kind 'fixed' (monto) o 'percent' (% del subtotal con minimo y maximo),
--      - delivery_minutes: tiempo de entrega esperado,
--      - grace_percent: gracia sobre ese tiempo antes de poder reportar al repartidor.
--    Pareja sin fila = «Envío no disponible» (no se puede pedir). Se retiran la tarifa base, por km y el recargo
--    (delivery_base_fee, delivery_fee_per_km, delivery_included_km, municipality_surcharge).
--  * businesses.own_delivery_pricing reemplaza a delivery_mode: el negocio usa sus tarifas propias por zona o las
--    de la app. Quien reparte ya no es una configuracion: se decide en cada pedido (propio, independiente).
--  * Se retira la asignacion automatica (orders_auto_assign): el negocio siempre asigna desde el pedido.
--  * orders.in_transit_at / report_available_at: el tiempo corre desde que el repartidor recoge el pedido; solo el
--    independiente se puede reportar y solo pasado el tiempo + gracia (lo exige business_report_transit_problem).
--  * orders.offer_until: mientras dura la busqueda de independientes el negocio no puede reofrecer el pedido.
--  * offer_order_to_independents(order, price): con tarifas propias el negocio fija lo que ofrece al repartidor;
--    si supera lo que pago el cliente, la diferencia la cubre el negocio (se liquida en efectivo al entregar).
--  * business_assign_least_busy: asigna al repartidor propio disponible con menos pedidos en curso.
-- =========================================================================================

-- ---------- 1. Precio propio y fin de delivery_mode / asignacion automatica ----------
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS own_delivery_pricing boolean NOT NULL DEFAULT false;
UPDATE public.businesses SET own_delivery_pricing = true WHERE delivery_mode = 'own';

DROP TRIGGER IF EXISTS orders_mode_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_enforce_delivery_mode();
DROP TRIGGER IF EXISTS businesses_normalize_auto_assign ON public.businesses;
DROP FUNCTION IF EXISTS public.businesses_normalize_auto_assign();
DROP TRIGGER IF EXISTS orders_auto_assign ON public.orders;
DROP FUNCTION IF EXISTS public.orders_auto_assign();

-- ---------- 2. Tabla de parejas ----------
ALTER TABLE public.municipality_fees DROP CONSTRAINT IF EXISTS municipality_fees_order_check;
ALTER TABLE public.municipality_fees ADD CONSTRAINT municipality_fees_order_check CHECK (municipality_a <= municipality_b);
ALTER TABLE public.municipality_fees
  ADD COLUMN IF NOT EXISTS fee_kind text NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS fee_value numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_min numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_max numeric(10,2) NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS delivery_minutes integer NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS grace_percent integer NOT NULL DEFAULT 25;

-- El envio de siempre era base + recargo: pasa a ser el monto fijo de la pareja.
UPDATE public.municipality_fees
SET fee_value = least(amount + coalesce((SELECT value FROM public.platform_settings WHERE key = 'delivery_base_fee'), 20), 1000)
WHERE fee_kind = 'fixed' AND fee_value = 0;
ALTER TABLE public.municipality_fees DROP COLUMN IF EXISTS amount;

ALTER TABLE public.municipality_fees
  ADD CONSTRAINT municipality_fees_kind_check CHECK (fee_kind IN ('fixed', 'percent')),
  ADD CONSTRAINT municipality_fees_value_check
    CHECK (fee_value >= 0 AND fee_value <= CASE fee_kind WHEN 'percent' THEN 100 ELSE 1000 END),
  ADD CONSTRAINT municipality_fees_range_check CHECK (fee_min >= 0 AND fee_max <= 1000 AND fee_min <= fee_max),
  ADD CONSTRAINT municipality_fees_minutes_check CHECK (delivery_minutes BETWEEN 5 AND 480),
  ADD CONSTRAINT municipality_fees_grace_check CHECK (grace_percent BETWEEN 0 AND 200);

-- Pedidos de siempre dentro de la zona del negocio: el envio base de antes.
INSERT INTO public.municipality_fees (municipality_a, municipality_b, fee_kind, fee_value)
SELECT DISTINCT b.municipality_key, b.municipality_key, 'fixed',
       coalesce((SELECT value FROM public.platform_settings WHERE key = 'delivery_base_fee'), 20)
FROM public.businesses b WHERE b.municipality_key IS NOT NULL
ON CONFLICT DO NOTHING;

-- ---------- 3. Calculo del envio ----------
-- Envio de una pareja para un subtotal; NULL si la pareja no esta configurada.
CREATE OR REPLACE FUNCTION public.zone_pair_fee(p_a text, p_b text, p_subtotal numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE f.fee_kind
           WHEN 'fixed' THEN f.fee_value
           ELSE least(greatest(round(coalesce(p_subtotal, 0) * f.fee_value / 100, 2), f.fee_min), f.fee_max)
         END
  FROM public.municipality_fees f
  WHERE f.municipality_a = least(p_a, p_b) AND f.municipality_b = greatest(p_a, p_b)
$$;
REVOKE ALL ON FUNCTION public.zone_pair_fee(text, text, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delivery_pricing(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb,
                                                   p_dest_key text DEFAULT NULL)
  RETURNS TABLE (delivery_cost numeric, driver_fee numeric, free_shipping boolean, sponsor text, surcharge numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  fee numeric;
  cov record;
BEGIN
  IF p_fulfillment <> 'delivery' THEN
    RETURN QUERY SELECT 0::numeric, 0::numeric, false, NULL::text, 0::numeric;
    RETURN;
  END IF;
  SELECT "deliveryCost" AS own_cost, own_delivery_pricing, free_shipping_min, free_shipping_sponsor,
         municipality_key INTO biz
  FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;

  IF biz.own_delivery_pricing THEN
    fee := coalesce(biz.own_cost, 0);
    IF p_dest_key IS NOT NULL AND biz.municipality_key IS NOT NULL AND p_dest_key <> biz.municipality_key THEN
      SELECT c.delivery_cost INTO cov FROM public.business_coverage c
      WHERE c.business_id = p_business AND c.municipality_key = p_dest_key;
      -- Zona que no atiende o sin costo configurado: no hay envio propio hasta alla.
      IF NOT FOUND OR cov.delivery_cost IS NULL THEN
        RAISE EXCEPTION 'Envío no disponible a tu municipio por ahora';
      END IF;
      fee := cov.delivery_cost;
    END IF;
  ELSE
    fee := public.zone_pair_fee(biz.municipality_key, coalesce(p_dest_key, biz.municipality_key), p_subtotal);
    IF fee IS NULL THEN
      -- Una zona que el negocio no atiende la rechaza orders_scope_check; si la atiende, falta la tarifa de la pareja.
      IF public.business_serves(p_business, coalesce(p_dest_key, biz.municipality_key)) THEN
        RAISE EXCEPTION 'Envío no disponible a tu municipio por ahora';
      END IF;
      fee := 0;
    END IF;
  END IF;

  free_shipping := biz.free_shipping_min IS NOT NULL AND p_subtotal >= biz.free_shipping_min
    -- Con tarifa de la app el subtotal debe cubrir la parte del repartidor; con tarifa propia no.
    AND (biz.own_delivery_pricing
         OR public.platform_setting('delivery_free_requires_fee_cover') = 0
         OR p_subtotal >= fee);
  delivery_cost := CASE WHEN free_shipping THEN 0 ELSE fee END;
  driver_fee := fee;
  sponsor := CASE
    WHEN NOT free_shipping THEN NULL
    WHEN biz.free_shipping_sponsor = 'coco' AND NOT biz.own_delivery_pricing
         AND public.platform_setting('coco_sponsor_enabled') > 0 THEN 'coco'
    ELSE 'business' END;
  surcharge := 0;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION public.delivery_pricing(uuid, text, numeric, jsonb, text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.municipality_surcharge(text, text);
DELETE FROM public.platform_settings WHERE key IN ('delivery_base_fee', 'delivery_fee_per_km', 'delivery_included_km');

-- Envio que se anuncia en las tarjetas de los negocios para la direccion elegida (o la zona del negocio).
-- fixed: monto; percent: % del subtotal entre minimo y maximo; unavailable: sin tarifa para esa zona.
CREATE OR REPLACE FUNCTION public.delivery_fee_hints(p_business_ids uuid[], p_address_id uuid DEFAULT NULL)
  RETURNS TABLE (business_id uuid, fee_kind text, fee_value numeric, fee_min numeric, fee_max numeric, unavailable boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  dest_key text;
BEGIN
  IF p_address_id IS NOT NULL THEN
    SELECT a.municipality_key INTO dest_key FROM public.user_addresses a
    WHERE a.id = p_address_id AND a.user_id = auth.uid();
  END IF;
  RETURN QUERY
  SELECT b.id,
         CASE WHEN b.own_delivery_pricing THEN 'fixed' ELSE coalesce(f.fee_kind, 'fixed') END,
         CASE WHEN b.own_delivery_pricing THEN coalesce(c.delivery_cost, b."deliveryCost", 0) ELSE coalesce(f.fee_value, 0) END,
         CASE WHEN b.own_delivery_pricing THEN 0 ELSE coalesce(f.fee_min, 0) END,
         CASE WHEN b.own_delivery_pricing THEN 0 ELSE coalesce(f.fee_max, 0) END,
         CASE WHEN b.own_delivery_pricing
                THEN (coalesce(dest_key, b.municipality_key) IS DISTINCT FROM b.municipality_key AND c.delivery_cost IS NULL)
              ELSE f.municipality_a IS NULL END
  FROM public.businesses b
  LEFT JOIN public.business_coverage c ON c.business_id = b.id AND c.municipality_key = dest_key
  LEFT JOIN public.municipality_fees f ON f.municipality_a = least(b.municipality_key, coalesce(dest_key, b.municipality_key))
                                     AND f.municipality_b = greatest(b.municipality_key, coalesce(dest_key, b.municipality_key))
  WHERE b.id = ANY (p_business_ids);
END $$;
REVOKE ALL ON FUNCTION public.delivery_fee_hints(uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_fee_hints(uuid[], uuid) TO authenticated;

-- ---------- 4. Administracion de parejas ----------
DROP FUNCTION IF EXISTS public.app_admin_municipality_fees();
CREATE FUNCTION public.app_admin_municipality_fees()
  RETURNS TABLE (municipality_a text, municipality_b text, fee_kind text, fee_value numeric, fee_min numeric,
                 fee_max numeric, delivery_minutes integer, grace_percent integer, updated_at timestamptz, needed boolean)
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
    SELECT x.k AS a, y.k AS b FROM keys x JOIN keys y ON x.k <= y.k
    UNION SELECT f.municipality_a, f.municipality_b FROM public.municipality_fees f
  )
  SELECT p.a, p.b, f.fee_kind, f.fee_value, f.fee_min, f.fee_max, f.delivery_minutes, f.grace_percent, f.updated_at,
         -- needed: algun negocio esta en una zona de la pareja y atiende la otra (o la misma), y no puede vender sin ella.
         EXISTS (SELECT 1 FROM public.businesses b
                 WHERE (b.municipality_key = p.a AND (p.a = p.b OR EXISTS (
                          SELECT 1 FROM public.business_coverage c WHERE c.business_id = b.id AND c.municipality_key = p.b)))
                    OR (b.municipality_key = p.b AND p.a <> p.b AND EXISTS (
                          SELECT 1 FROM public.business_coverage c WHERE c.business_id = b.id AND c.municipality_key = p.a)))
  FROM pairs p
  LEFT JOIN public.municipality_fees f ON f.municipality_a = p.a AND f.municipality_b = p.b
  ORDER BY p.a, p.b;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_municipality_fees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_municipality_fees() TO authenticated;

DROP FUNCTION IF EXISTS public.app_admin_set_municipality_fee(text, text, numeric);
-- Fija la tarifa y los tiempos de una pareja (en cualquier orden; A = A es la misma zona) o la quita con p_kind NULL.
CREATE FUNCTION public.app_admin_set_municipality_fee(
  p_a text, p_b text, p_kind text, p_value numeric DEFAULT NULL, p_min numeric DEFAULT 0, p_max numeric DEFAULT 1000,
  p_minutes integer DEFAULT 45, p_grace integer DEFAULT 25
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a text := least(p_a, p_b);
  b text := greatest(p_a, p_b);
  old_row jsonb;
BEGIN
  PERFORM public.assert_admin();
  IF a IS NULL OR b IS NULL THEN
    RAISE EXCEPTION 'Elige las dos zonas';
  END IF;
  IF (SELECT count(*) FROM public.mx_zones z WHERE z.key IN (a, b)) <> (CASE WHEN a = b THEN 1 ELSE 2 END) THEN
    RAISE EXCEPTION 'Zona no válida';
  END IF;
  IF p_kind IS NOT NULL THEN
    IF p_kind NOT IN ('fixed', 'percent') THEN
      RAISE EXCEPTION 'Elige monto fijo o porcentaje';
    END IF;
    IF p_kind = 'percent' AND (p_value IS NULL OR p_value < 0 OR p_value > 100) THEN
      RAISE EXCEPTION 'El porcentaje debe estar entre 0 y 100';
    END IF;
    IF p_kind = 'fixed' AND (p_value IS NULL OR p_value < 0 OR p_value > 1000) THEN
      RAISE EXCEPTION 'El envío debe estar entre $0 y $1,000';
    END IF;
    IF p_kind = 'percent' AND (p_min < 0 OR p_max > 1000 OR p_min > p_max) THEN
      RAISE EXCEPTION 'El mínimo y el máximo del envío deben estar entre $0 y $1,000, con el mínimo menor al máximo';
    END IF;
    IF p_minutes NOT BETWEEN 5 AND 480 THEN
      RAISE EXCEPTION 'El tiempo de entrega debe estar entre 5 y 480 minutos';
    END IF;
    IF p_grace NOT BETWEEN 0 AND 200 THEN
      RAISE EXCEPTION 'La gracia debe estar entre 0 y 200 por ciento';
    END IF;
  END IF;

  SELECT to_jsonb(f) - 'updated_by' INTO old_row FROM public.municipality_fees f
  WHERE f.municipality_a = a AND f.municipality_b = b FOR UPDATE;

  IF p_kind IS NULL THEN
    DELETE FROM public.municipality_fees f WHERE f.municipality_a = a AND f.municipality_b = b;
  ELSE
    INSERT INTO public.municipality_fees AS f (municipality_a, municipality_b, fee_kind, fee_value, fee_min, fee_max,
                                               delivery_minutes, grace_percent, updated_at, updated_by)
    VALUES (a, b, p_kind, round(p_value, 2), CASE WHEN p_kind = 'percent' THEN round(p_min, 2) ELSE 0 END,
            CASE WHEN p_kind = 'percent' THEN round(p_max, 2) ELSE 1000 END, p_minutes, p_grace, now(), auth.uid())
    ON CONFLICT (municipality_a, municipality_b) DO UPDATE
      SET fee_kind = EXCLUDED.fee_kind, fee_value = EXCLUDED.fee_value, fee_min = EXCLUDED.fee_min,
          fee_max = EXCLUDED.fee_max, delivery_minutes = EXCLUDED.delivery_minutes,
          grace_percent = EXCLUDED.grace_percent, updated_at = now(), updated_by = auth.uid();
  END IF;

  PERFORM public.admin_log('municipality_fee', 'municipality_pair', a || ' ↔ ' || b,
    jsonb_build_object('from', old_row, 'to', CASE WHEN p_kind IS NULL THEN NULL ELSE
      jsonb_build_object('kind', p_kind, 'value', p_value, 'min', p_min, 'max', p_max, 'minutes', p_minutes, 'grace', p_grace) END));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_municipality_fee(text, text, text, numeric, numeric, numeric, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_municipality_fee(text, text, text, numeric, numeric, numeric, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_business_detail(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz public.businesses;
  owner_row public.users;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO biz FROM public.businesses WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  SELECT * INTO owner_row FROM public.users WHERE id = biz."ownerId";
  RETURN jsonb_build_object(
    'id', biz.id,
    'name', biz.name,
    'description', biz.description,
    'category', biz.category,
    'status', biz.status,
    'phone', biz.phone,
    'address', biz.address,
    'logo_url', biz."logoUrl",
    'cover_url', biz."coverUrl",
    'is_open', coalesce(biz."isOpen", false),
    'fulfillment_modes', to_jsonb(biz.fulfillment_modes),
    'plan', biz.plan,
    'timezone', biz.timezone,
    'rating', biz.rating,
    'weekly_debt', coalesce(biz."weeklyDebt", 0),
    'last_payment_date', biz."lastPaymentDate",
    'payment_deadline', biz."paymentDeadline",
    'deposit_amount', biz.deposit_amount,
    'min_order', biz."minOrder",
    'own_delivery_pricing', biz.own_delivery_pricing,
    'free_shipping_min', biz.free_shipping_min,
    'free_shipping_sponsor', biz.free_shipping_sponsor,
    'created_at', biz."createdAt",
    'owner', jsonb_build_object('id', owner_row.id, 'name', owner_row.name, 'email', owner_row.email,
                                'phone', owner_row.phone, 'status', owner_row.status),
    'orders_total',     (SELECT count(*) FROM public.orders WHERE business_id = p_id),
    'orders_delivered', (SELECT count(*) FROM public.orders WHERE business_id = p_id AND status = 'delivered'),
    'orders_cancelled', (SELECT count(*) FROM public.orders WHERE business_id = p_id AND status = 'cancelled'),
    'orders_30d',       (SELECT count(*) FROM public.orders WHERE business_id = p_id AND created_at >= now() - interval '30 days'),
    'sales_30d',        (SELECT coalesce(sum(total), 0) FROM public.orders WHERE business_id = p_id AND status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '30 days'),
    'fees_total',       (SELECT coalesce(sum(platform_fee), 0) FROM public.orders WHERE business_id = p_id),
    'drivers_linked',   (SELECT count(*) FROM public.business_drivers WHERE business_id = p_id AND status = 'active'),
    'products',         (SELECT count(*) FROM public.products WHERE business_id = p_id)
  );
END $$;

ALTER TABLE public.businesses DROP COLUMN IF EXISTS delivery_mode;

-- ---------- 5. Ofertas a independientes ----------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS offer_until timestamptz,
  ADD COLUMN IF NOT EXISTS in_transit_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_available_at timestamptz;

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.driver_fee, o.expires_at, b.name AS business_name,
         b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
      AND d IS DISTINCT FROM ord.owner_id
      AND public.driver_covers_order(d, p_order_id)
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Tu parte $' || to_char(ord.driver_fee, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;

-- Un pedido de negocio solo se le ofrece a un independiente si el negocio lo anuncio (ya hay ofertas) o es mandado.
CREATE OR REPLACE FUNCTION public.offer_open_orders_to_driver(p_driver_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, p_driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery'
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle)
      AND p_driver_id IS DISTINCT FROM b."ownerId"
      AND public.driver_covers_order(p_driver_id, o.id)
      AND (
        -- Un mandado se le ofrece a todo independiente en linea (que lo cubra) mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        -- Un pedido solo mientras dure la busqueda que el negocio inicio.
        OR o.offer_until > now()
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.offer_order_to_independents(uuid);
CREATE FUNCTION public.offer_order_to_independents(p_order_id uuid, p_price numeric DEFAULT NULL) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  total integer;
  until_at timestamptz;
BEGIN
  SELECT o.business_id, o.status, o.driver_id, o.fulfillment, o.offer_until, b.own_delivery_pricing INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL OR ord.fulfillment <> 'delivery' THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;
  IF ord.offer_until IS NOT NULL AND ord.offer_until > now() THEN
    RAISE EXCEPTION 'Ya se está buscando repartidor: espera a que termine el tiempo de espera';
  END IF;
  IF p_price IS NOT NULL THEN
    IF NOT ord.own_delivery_pricing THEN
      RAISE EXCEPTION 'Solo con tarifas propias puedes fijar lo que ofreces al repartidor';
    END IF;
    IF p_price <= 0 OR p_price > 1000 THEN
      RAISE EXCEPTION 'El envío que ofreces debe estar entre $0.01 y $1,000';
    END IF;
    UPDATE public.orders SET driver_fee = round(p_price, 2) WHERE id = p_order_id;
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*), max(expires_at) INTO total, until_at FROM public.order_offers
  WHERE order_id = p_order_id AND expires_at > now();
  IF total = 0 THEN
    RAISE EXCEPTION '%', public.no_independent_reason(p_order_id);
  END IF;
  UPDATE public.orders SET offer_until = until_at WHERE id = p_order_id;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.offer_order_to_independents(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offer_order_to_independents(uuid, numeric) TO authenticated;

-- ---------- 6. Asignar al repartidor propio con menos pedidos ----------
CREATE OR REPLACE FUNCTION public.business_assign_least_busy(p_order_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  chosen uuid;
BEGIN
  SELECT business_id, status, driver_id, fulfillment INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN
    RAISE EXCEPTION 'No tienes permiso para asignar repartidores';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL OR ord.fulfillment <> 'delivery' THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;
  chosen := public.pick_auto_driver(ord.business_id);
  IF chosen IS NULL THEN
    RAISE EXCEPTION 'No hay repartidores propios disponibles ahora';
  END IF;
  UPDATE public.orders SET status = 'assigned', driver_id = chosen, driver_type = 'business' WHERE id = p_order_id;
  RETURN chosen;
END $$;
REVOKE ALL ON FUNCTION public.business_assign_least_busy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_assign_least_busy(uuid) TO authenticated;

-- ---------- 7. Reporte con tiempo ----------
-- El tiempo corre desde que el repartidor recoge el pedido (pasa a «en camino»): entrega esperada de la pareja de
-- zonas + gracia. Solo un independiente se reporta (a un repartidor propio se le habla directamente).
CREATE OR REPLACE FUNCTION public.orders_transit_timer() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pair record;
  biz_key text;
BEGIN
  IF NEW.status = 'in_transit' THEN
    NEW.in_transit_at := now();
    NEW.report_available_at := NULL;
    IF NEW.driver_type = 'independent' AND NEW.business_id IS NOT NULL THEN
      SELECT municipality_key INTO biz_key FROM public.businesses WHERE id = NEW.business_id;
      SELECT f.delivery_minutes, f.grace_percent INTO pair FROM public.municipality_fees f
      WHERE f.municipality_a = least(biz_key, coalesce(NEW.delivery_municipality_key, biz_key))
        AND f.municipality_b = greatest(biz_key, coalesce(NEW.delivery_municipality_key, biz_key));
      IF FOUND THEN
        NEW.report_available_at := now() + make_interval(mins => ceil(pair.delivery_minutes * (1 + pair.grace_percent / 100.0))::int);
      END IF;
    END IF;
  ELSIF NEW.status <> 'delivered' THEN
    NEW.in_transit_at := NULL;
    NEW.report_available_at := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_transit_timer() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_transit_timer ON public.orders;
CREATE TRIGGER orders_transit_timer BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION public.orders_transit_timer();

-- Los pedidos que ya van en camino arrancan su tiempo ahora si su pareja tiene tarifa.
UPDATE public.orders o
SET in_transit_at = coalesce(o.in_transit_at, o.updated_at),
    report_available_at = o.updated_at + make_interval(mins => ceil(f.delivery_minutes * (1 + f.grace_percent / 100.0))::int)
FROM public.businesses b, public.municipality_fees f
WHERE o.status = 'in_transit' AND o.driver_type = 'independent' AND b.id = o.business_id
  AND f.municipality_a = least(b.municipality_key, coalesce(o.delivery_municipality_key, b.municipality_key))
  AND f.municipality_b = greatest(b.municipality_key, coalesce(o.delivery_municipality_key, b.municipality_key));

CREATE OR REPLACE FUNCTION public.business_report_transit_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL, p_action text DEFAULT 'release')
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  label text;
BEGIN
  IF p_kind NOT IN ('unreachable', 'not_delivered', 'too_late', 'other') OR p_action NOT IN ('release', 'cancel') THEN
    RAISE EXCEPTION 'Datos del reporte no validos';
  END IF;
  IF p_kind = 'other' AND note IS NULL THEN
    RAISE EXCEPTION 'Cuéntanos qué pasó';
  END IF;

  SELECT o.id, o.business_id, o.client_id, o.driver_id, o.driver_type, o.status, o.fulfillment, o.report_available_at INTO ord
  FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.business_id IS NULL
     OR NOT public.has_business_permission(ord.business_id, CASE p_action WHEN 'cancel' THEN 'orders_cancel' ELSE 'orders_assign' END) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'in_transit' OR ord.fulfillment <> 'delivery' OR ord.driver_id IS NULL THEN
    RAISE EXCEPTION 'Solo se reporta un pedido a domicilio que va en camino';
  END IF;
  -- El dueño que entrega el mismo no se reporta a si mismo.
  IF ord.driver_id = auth.uid() THEN
    RAISE EXCEPTION 'Tú entregas este pedido';
  END IF;
  IF ord.driver_type IS DISTINCT FROM 'independent' THEN
    RAISE EXCEPTION 'Este repartidor es de tu equipo: contáctalo directamente';
  END IF;
  IF ord.report_available_at IS NULL THEN
    RAISE EXCEPTION 'El tiempo de entrega de esta ruta aún no está configurado: contacta a soporte';
  END IF;
  IF ord.report_available_at > now() THEN
    RAISE EXCEPTION 'Aún no puedes reportar: el repartidor tiene tiempo de entrega hasta dentro de % min',
      ceil(extract(epoch FROM ord.report_available_at - now()) / 60)::int;
  END IF;

  label := CASE p_kind
    WHEN 'unreachable' THEN 'El repartidor no responde'
    WHEN 'not_delivered' THEN 'El repartidor no entregó el pedido'
    WHEN 'too_late' THEN 'El repartidor tardó demasiado'
    ELSE 'Problema con el repartidor'
  END;

  INSERT INTO public.order_business_reports (order_id, business_id, reported_by, driver_id, kind, action, note)
  VALUES (p_order_id, ord.business_id, auth.uid(), ord.driver_id, p_kind, p_action, note);

  PERFORM set_config('coco.transit_resolve', 'on', true);
  IF p_action = 'release' THEN
    UPDATE public.orders
    SET status = 'accepted', driver_id = NULL, driver_type = NULL, pin_released_at = NULL, offer_until = NULL
    WHERE id = p_order_id;
    -- El repartidor reportado no vuelve a ver este pedido como oferta.
    DELETE FROM public.order_offers WHERE order_id = p_order_id AND driver_id = ord.driver_id;
    UPDATE public.order_pins SET attempts = 0, locked_until = NULL WHERE order_id = p_order_id;
  ELSE
    UPDATE public.orders
    SET status = 'cancelled', cancelled_by = 'business',
        cancellation_reason = left(label || coalesce(': ' || note, ''), 300)
    WHERE id = p_order_id;
  END IF;
  PERFORM set_config('coco.transit_resolve', 'off', true);

  PERFORM public.send_push(ARRAY[ord.driver_id],
    CASE p_action WHEN 'cancel' THEN 'Pedido cancelado' ELSE 'Pedido retirado' END,
    CASE p_action WHEN 'cancel' THEN 'El negocio canceló el pedido: ' ELSE 'El negocio retiró el pedido: ' END || label,
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id));
  IF p_action = 'release' THEN
    PERFORM public.send_push(array_remove(ARRAY[ord.client_id], auth.uid()), 'Tu pedido sale con otro repartidor',
      'El negocio reasignará tu pedido; te avisaremos cuando vaya en camino.',
      jsonb_build_object('type', 'order_released', 'orderId', p_order_id));
  END IF;
END $function$;
REVOKE ALL ON FUNCTION public.business_report_transit_problem(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_report_transit_problem(uuid, text, text, text) TO authenticated;
