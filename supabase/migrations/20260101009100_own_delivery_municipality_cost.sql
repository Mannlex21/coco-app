-- Alcance por municipio 4/4: TARIFAS DEL NEGOCIO CON REPARTIDOR PROPIO por municipio de entrega.
--
--  * El costo de envío de su PROPIO municipio sigue siendo businesses."deliveryCost" (el campo global de siempre:
--    no cambia de valor ni de lugar, así que lo existente queda migrado tal cual).
--  * business_coverage.delivery_cost: costo para cada municipio ADICIONAL de su alcance (NULL = sin costo).
--  * delivery_pricing en modo 'own': entrega en su municipio -> "deliveryCost"; en otro municipio de su alcance ->
--    su delivery_cost; sin costo -> «Envío no disponible a tu municipio por ahora» (mismo mensaje y mismo camino que
--    la tarifa entre municipios de 9000: delivery_quote lo devuelve en `unavailable`, el pedido no se crea, también
--    por API). El recargo del admin (municipality_fees) no aplica a modo 'own'. Modos 'independent'/'both' sin cambios.
--  * El dueño (o admin) solo puede cambiar delivery_cost de sus filas (privilegio por columna + política), 0..1000.
--  * Datos: los municipios adicionales que ya atienden los negocios reciben su "deliveryCost" actual (lo que ya
--    cobraban ahí), para que sus pedidos sigan funcionando.
--
-- Reversible: ALTER TABLE business_coverage DROP COLUMN delivery_cost; DROP POLICY business_coverage_update;
-- restaurar delivery_pricing de 9000.

-- ---------- Columna ----------
ALTER TABLE public.business_coverage ADD COLUMN IF NOT EXISTS delivery_cost numeric(10,2)
  CONSTRAINT business_coverage_delivery_cost_check CHECK (delivery_cost IS NULL OR (delivery_cost >= 0 AND delivery_cost <= 1000));

-- Solo se puede editar el costo (no mover la fila a otro negocio o municipio).
REVOKE UPDATE ON public.business_coverage FROM anon, authenticated;
GRANT UPDATE (delivery_cost) ON public.business_coverage TO authenticated;
DROP POLICY IF EXISTS business_coverage_update ON public.business_coverage;
CREATE POLICY business_coverage_update ON public.business_coverage FOR UPDATE TO authenticated
  USING (public.is_business_owner(business_id) OR public.is_admin())
  WITH CHECK (public.is_business_owner(business_id) OR public.is_admin());

-- ---------- Precio del envío ----------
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
    IF p_dest_key IS NOT NULL AND p_dest_key IS DISTINCT FROM biz.municipality_key THEN
      SELECT c.delivery_cost INTO cov FROM public.business_coverage c
      WHERE c.business_id = p_business AND c.municipality_key = p_dest_key;
      -- Un municipio que el negocio no atiende lo rechaza orders_scope_check con su propio mensaje.
      IF FOUND AND biz.municipality_key IS NOT NULL THEN
        IF cov.delivery_cost IS NULL THEN
          RAISE EXCEPTION 'Envío no disponible a tu municipio por ahora';
        END IF;
        fee := cov.delivery_cost;
      END IF;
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

-- ---------- Datos ----------
UPDATE public.business_coverage c
SET delivery_cost = least(greatest(coalesce(b."deliveryCost", 0), 0), 1000)
FROM public.businesses b
WHERE b.id = c.business_id AND c.delivery_cost IS NULL
  AND c.municipality_key IS DISTINCT FROM b.municipality_key;
