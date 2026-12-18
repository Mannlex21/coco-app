-- El repartidor ve sus calificaciones y comentarios sin saber quién los escribió.
DROP POLICY IF EXISTS order_reviews_select ON public.order_reviews;
CREATE POLICY order_reviews_select ON public.order_reviews FOR SELECT TO authenticated
  USING (client_id = auth.uid() OR public.has_business_permission(business_id, 'reviews_view'));

CREATE OR REPLACE FUNCTION public.driver_reviews(p_limit integer DEFAULT 50)
RETURNS TABLE (rating integer, comment text, created_on date, stars integer[], average numeric, total integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH mine AS (
    SELECT driver_rating, comment, created_at FROM public.order_reviews
    WHERE driver_id = auth.uid() AND driver_rating IS NOT NULL
  )
  SELECT m.driver_rating::int, m.comment, m.created_at::date,
         (SELECT array_agg((SELECT count(*)::int FROM mine WHERE mine.driver_rating = s) ORDER BY s) FROM generate_series(1, 5) AS s),
         (SELECT round(avg(driver_rating), 2) FROM mine),
         (SELECT count(*)::int FROM mine)
  FROM mine m
  ORDER BY m.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
$$;
REVOKE ALL ON FUNCTION public.driver_reviews(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_reviews(integer) TO authenticated;

DROP FUNCTION IF EXISTS public.business_reviews(uuid, integer);
CREATE OR REPLACE FUNCTION public.business_reviews(p_business_id uuid, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, rating integer, title text, comment text, reviewer text, created_at timestamp with time zone, driver_name text, driver_rating integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT r.order_id, r.business_rating::int, r.title, r.comment,
         coalesce(
           nullif(split_part(btrim(u.name), ' ', 1), '')
             || CASE WHEN split_part(btrim(u.name), ' ', 2) <> ''
                     THEN ' ' || upper(left(split_part(btrim(u.name), ' ', 2), 1)) || '.' ELSE '' END,
           'Cliente'),
         r.created_at,
         -- Quién llevó el pedido y su calificación: solo para el equipo del negocio.
         CASE WHEN public.has_business_permission(p_business_id, 'reviews_view') THEN d.name::text END,
         CASE WHEN public.has_business_permission(p_business_id, 'reviews_view') THEN r.driver_rating::int END
  FROM public.order_reviews r
  LEFT JOIN public.users d ON d.id = r.driver_id
  LEFT JOIN public.users u ON u.id = r.client_id
  WHERE r.business_id = p_business_id AND r.business_rating IS NOT NULL
  ORDER BY r.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
$function$;
REVOKE ALL ON FUNCTION public.business_reviews(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_reviews(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
