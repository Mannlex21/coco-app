-- Correcciones de QA (10-Dic-2026):
--
--  * L-64 (orders_mode_guard): el trigger solo miraba NEW.driver_type; un UPDATE de driver_id que no fijaba
--    driver_type pasaba aunque el repartidor no correspondiera al modo del negocio. Ahora, si driver_type viene
--    vacío, se deduce del repartidor real (propio = vínculo activo en business_drivers o el dueño mismo; si no,
--    independiente), se guarda y se valida igual.
--  * L-67 (delivery_pricing, modo 'own'): entregar en un municipio que el negocio NO atiende cobraba su
--    "deliveryCost"; ahora es «Envío no disponible a tu municipio por ahora» (delivery_quote -> unavailable,
--    el pedido no se crea, también por API), igual que un municipio del alcance sin costo.
--
-- Reversible: restaurar orders_enforce_delivery_mode de 4500 y delivery_pricing de 9100.

-- ---------- L-64 ----------
CREATE OR REPLACE FUNCTION public.orders_enforce_delivery_mode() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  mode text;
  owner uuid;
BEGIN
  SELECT delivery_mode, "ownerId" INTO mode, owner FROM public.businesses WHERE id = NEW.business_id;
  IF NEW.driver_type IS NULL THEN
    NEW.driver_type := CASE
      WHEN NEW.driver_id = owner
        OR EXISTS (SELECT 1 FROM public.business_drivers bd
                   WHERE bd.business_id = NEW.business_id AND bd.driver_id = NEW.driver_id AND bd.status = 'active')
      THEN 'business' ELSE 'independent' END;
  END IF;
  IF NEW.driver_type = 'business' AND mode = 'independent' THEN
    RAISE EXCEPTION 'Este negocio solo reparte con repartidores independientes';
  END IF;
  IF NEW.driver_type = 'independent' AND mode = 'own' THEN
    RAISE EXCEPTION 'Este negocio solo reparte con sus propios repartidores';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_enforce_delivery_mode() FROM PUBLIC, anon, authenticated;

-- ---------- L-67 ----------
CREATE OR REPLACE FUNCTION public.delivery_pricing(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb,
                                                   p_dest_key text DEFAULT NULL)
  RETURNS TABLE (delivery_cost numeric, driver_fee numeric, free_shipping boolean, sponsor text, surcharge numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  km numeric;
  fee numeric;
  extra numeric := 0;
  cov record;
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
    IF p_dest_key IS NOT NULL AND biz.municipality_key IS NOT NULL AND p_dest_key <> biz.municipality_key THEN
      SELECT c.delivery_cost INTO cov FROM public.business_coverage c
      WHERE c.business_id = p_business AND c.municipality_key = p_dest_key;
      -- Municipio que no atiende o sin costo configurado: no hay envío propio hasta allá.
      IF NOT FOUND OR cov.delivery_cost IS NULL THEN
        RAISE EXCEPTION 'Envío no disponible a tu municipio por ahora';
      END IF;
      fee := cov.delivery_cost;
    END IF;
  ELSE
    extra := public.municipality_surcharge(biz.municipality_key, p_dest_key);
    IF extra IS NULL THEN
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
