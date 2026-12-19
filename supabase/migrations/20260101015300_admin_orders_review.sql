-- La lista de pedidos de admin dice cuales conviene revisar (orders.needs_review) y a que distancia se entrego.
-- Cambia las columnas devueltas, asi que se vuelve a crear; las apps anteriores ignoran las nuevas.
DROP FUNCTION IF EXISTS public.app_admin_orders(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.app_admin_orders(
  p_status text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, status text, kind text, fulfillment text, business_name text, client_name text, driver_name text,
  total numeric, platform_fee numeric, payment_status text, created_at timestamptz,
  needs_review boolean, review_distance_m numeric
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
         CASE WHEN o.needs_review AND public.geo_valid(o.delivery_location) AND public.geo_valid(o.delivered_location)
              THEN round(public.geo_distance_m(o.delivery_location, o.delivered_location)::numeric) END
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
