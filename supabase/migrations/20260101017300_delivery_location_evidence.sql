-- Ubicacion como prueba de entrega: se marca para revisar la entrega sin ubicacion con PIN liberado, y el admin ve
-- PIN, forma de pago y distancia para decidir quien responde ante un contracargo.
CREATE OR REPLACE FUNCTION public.orders_geo() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pos record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Copia fija de las referencias de la direccion: editarla despues no cambia el pedido.
    NEW.delivery_reference := (
      SELECT left(nullif(btrim(a.address_parts ->> 'notes'), ''), 100) FROM public.user_addresses a
      WHERE a.id = NEW.address_id AND a.user_id = NEW.client_id);
    NEW.delivered_location := NULL;
    NEW.needs_review := false;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    NEW.delivery_reference := OLD.delivery_reference;
    NEW.delivered_location := OLD.delivered_location;
    NEW.needs_review := OLD.needs_review;
  END IF;
  -- Solo cuando lo entrega el propio repartidor: la app manda su posicion justo antes de marcar entregado.
  IF OLD.status = 'in_transit' AND NEW.status = 'delivered' AND NEW.fulfillment = 'delivery'
     AND NEW.driver_id = auth.uid() THEN
    SELECT l.lat, l.lng INTO pos FROM public.driver_current_location l
    WHERE l.driver_id = NEW.driver_id AND l.updated_at > now() - interval '2 minutes';
    IF FOUND THEN
      NEW.delivered_location := jsonb_build_object('lat', pos.lat, 'lng', pos.lng);
      NEW.needs_review := public.geo_valid(NEW.delivery_location)
        AND public.geo_distance_m(NEW.delivery_location, NEW.delivered_location) > 200;
    ELSE
      -- Con el PIN liberado, la ubicacion es la unica prueba del repartidor: si falta, se revisa.
      NEW.needs_review := NEW.pin_released_at IS NOT NULL AND public.platform_setting('map_enabled') > 0;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP FUNCTION IF EXISTS public.app_admin_orders(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.app_admin_orders(
  p_status text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, status text, kind text, fulfillment text, business_name text, client_name text, driver_name text,
  total numeric, platform_fee numeric, payment_status text, created_at timestamptz,
  needs_review boolean, review_distance_m numeric,
  payment_method text, pin_required boolean, pin_released boolean, own_driver boolean
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id, o.status::text, o.kind::text, o.fulfillment::text, b.name::text, o.client_name::text, d.name::text,
         o.total::numeric, o.platform_fee::numeric, o.payment_status::text, o.created_at,
         o.needs_review,
         -- NULL: no habia ubicacion reciente al entregar (o la direccion no tiene pin).
         CASE WHEN o.status = 'delivered' AND public.geo_valid(o.delivery_location) AND public.geo_valid(o.delivered_location)
              THEN round(public.geo_distance_m(o.delivery_location, o.delivered_location)::numeric) END,
         o.payment_method::text, o.pin_required, o.pin_released_at IS NOT NULL, o.driver_type IS NOT DISTINCT FROM 'business'
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  WHERE (p_status IS NULL
         OR (p_status = 'active' AND o.status IN ('pending', 'accepted', 'assigned', 'in_transit'))
         OR o.status = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR b.name ILIKE '%' || btrim(p_search) || '%'
         OR o.client_name ILIKE '%' || btrim(p_search) || '%'
         OR o.id::text ILIKE btrim(p_search) || '%')
  ORDER BY o.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_orders(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_orders(text, text, integer, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
