-- Calificaciones de negocios.
--   * Cada reseña sigue ligada a un pedido entregado (una por pedido): estrellas 1-5, título y comentario.
--   * businesses.rating ahora se recalcula solo (antes nada lo actualizaba).
--   * Cualquier usuario autenticado puede leer las reseñas de un negocio con el nombre abreviado del autor;
--     el correo y demás datos del cliente no se exponen.

ALTER TABLE public.order_reviews
  ADD COLUMN IF NOT EXISTS title text
    CONSTRAINT order_reviews_title_check CHECK (title IS NULL OR char_length(title) <= 80);

DROP FUNCTION IF EXISTS public.rate_order(uuid, integer, integer, text);
CREATE OR REPLACE FUNCTION public.rate_order(
  p_order_id uuid, p_driver_rating integer, p_business_rating integer,
  p_comment text DEFAULT NULL, p_title text DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT client_id, business_id, driver_id, status INTO ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'delivered' THEN
    RAISE EXCEPTION 'Solo puedes calificar un pedido entregado';
  END IF;
  -- Un mandado no tiene negocio: solo se califica al repartidor.
  IF ord.business_id IS NULL AND p_driver_rating IS NULL THEN
    RAISE EXCEPTION 'Califica al repartidor';
  END IF;
  INSERT INTO public.order_reviews (order_id, client_id, business_id, driver_id, driver_rating, business_rating, title, comment)
  VALUES (p_order_id, ord.client_id, ord.business_id, ord.driver_id, p_driver_rating,
          CASE WHEN ord.business_id IS NULL THEN NULL ELSE p_business_rating END,
          left(nullif(btrim(coalesce(p_title, '')), ''), 80),
          nullif(btrim(coalesce(p_comment, '')), ''));
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Este pedido ya fue calificado';
END $$;
REVOKE ALL ON FUNCTION public.rate_order(uuid, integer, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_order(uuid, integer, integer, text, text) TO authenticated;

-- Promedio del negocio siempre al dia.
CREATE OR REPLACE FUNCTION public.order_reviews_refresh_rating() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid := coalesce(NEW.business_id, OLD.business_id);
BEGIN
  IF biz IS NOT NULL THEN
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET rating = coalesce(
      (SELECT round(avg(business_rating)::numeric, 1) FROM public.order_reviews
        WHERE business_id = biz AND business_rating IS NOT NULL), 0)
    WHERE id = biz;
    PERFORM set_config('coco.business_admin', 'off', true);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS order_reviews_refresh_rating ON public.order_reviews;
CREATE TRIGGER order_reviews_refresh_rating
  AFTER INSERT OR DELETE OR UPDATE OF business_rating ON public.order_reviews
  FOR EACH ROW EXECUTE FUNCTION public.order_reviews_refresh_rating();

UPDATE public.businesses b SET rating = r.avg_rating
FROM (SELECT business_id, round(avg(business_rating)::numeric, 1) AS avg_rating
      FROM public.order_reviews WHERE business_rating IS NOT NULL GROUP BY business_id) r
WHERE b.id = r.business_id;

-- Reseñas de un negocio (las mas recientes primero). Autor: nombre y la inicial del apellido.
CREATE OR REPLACE FUNCTION public.business_reviews(p_business_id uuid, p_limit integer DEFAULT 50)
  RETURNS TABLE (id uuid, rating integer, title text, comment text, reviewer text, created_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT r.order_id, r.business_rating::int, r.title, r.comment,
         coalesce(
           nullif(split_part(btrim(u.name), ' ', 1), '')
             || CASE WHEN split_part(btrim(u.name), ' ', 2) <> ''
                     THEN ' ' || upper(left(split_part(btrim(u.name), ' ', 2), 1)) || '.' ELSE '' END,
           'Cliente'),
         r.created_at
  FROM public.order_reviews r
  LEFT JOIN public.users u ON u.id = r.client_id
  WHERE r.business_id = p_business_id AND r.business_rating IS NOT NULL
  ORDER BY r.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
$$;
REVOKE ALL ON FUNCTION public.business_reviews(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_reviews(uuid, integer) TO authenticated;

-- Resumen: promedio, total y cuántas hay por cada número de estrellas.
CREATE OR REPLACE FUNCTION public.business_review_summary(p_business_id uuid)
  RETURNS TABLE (average numeric, total integer, stars jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT coalesce(round(avg(business_rating)::numeric, 1), 0), count(*)::int,
         jsonb_build_object(
           '1', count(*) FILTER (WHERE business_rating = 1), '2', count(*) FILTER (WHERE business_rating = 2),
           '3', count(*) FILTER (WHERE business_rating = 3), '4', count(*) FILTER (WHERE business_rating = 4),
           '5', count(*) FILTER (WHERE business_rating = 5))
  FROM public.order_reviews WHERE business_id = p_business_id AND business_rating IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.business_review_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_review_summary(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
