-- Reportar reseñas y bloquear a su autor (App Store, regla 1.2: contenido de otros usuarios).
--   * Reportar u ocultar quita la reseña solo para quien lo hizo; el promedio no cambia.
--   * El administrador puede quitar el texto para todos (las estrellas se quedan).
--   * La reseña gana un id propio: el repartidor no debe recibir el pedido, que delata al autor.
ALTER TABLE public.order_reviews
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS order_reviews_id_idx ON public.order_reviews (id);

CREATE TABLE IF NOT EXISTS public.review_reports (
  review_id   uuid NOT NULL REFERENCES public.order_reviews(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason      text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 250),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  PRIMARY KEY (review_id, reporter_id)
);
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
-- Sin políticas: solo se leen y escriben con las funciones de abajo.
ALTER TABLE public.review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

-- Autor de una reseña que quien llama puede ver (la de un negocio, o la que recibió como repartidor).
CREATE OR REPLACE FUNCTION public.visible_review_author(p_review_id uuid) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  author uuid;
BEGIN
  SELECT client_id INTO author FROM public.order_reviews
  WHERE id = p_review_id AND auth.uid() IS NOT NULL AND (business_rating IS NOT NULL OR driver_id = auth.uid());
  IF author IS NULL THEN
    RAISE EXCEPTION 'Reseña no encontrada';
  END IF;
  IF author = auth.uid() THEN
    RAISE EXCEPTION 'Esta reseña es tuya';
  END IF;
  RETURN author;
END $$;
REVOKE ALL ON FUNCTION public.visible_review_author(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.report_review(p_review_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.visible_review_author(p_review_id);
  INSERT INTO public.review_reports (review_id, reporter_id, reason)
  VALUES (p_review_id, auth.uid(), left(btrim(p_reason), 250))
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    PERFORM public.notify_admins('admin_report', 'Reseña reportada', left(btrim(p_reason), 250));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.block_review_author(p_review_id uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (auth.uid(), public.visible_review_author(p_review_id))
  ON CONFLICT DO NOTHING
$$;

CREATE OR REPLACE FUNCTION public.review_hidden_for_me(p_review_id uuid, p_author uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (SELECT 1 FROM public.review_reports WHERE review_id = p_review_id AND reporter_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_blocks WHERE blocker_id = auth.uid() AND blocked_id = p_author)
$$;
REVOKE ALL ON FUNCTION public.review_hidden_for_me(uuid, uuid) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.business_reviews(uuid, integer);
CREATE OR REPLACE FUNCTION public.business_reviews(p_business_id uuid, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, rating integer, title text, comment text, reviewer text, created_at timestamp with time zone, driver_name text, driver_rating integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT r.id, r.business_rating::int,
         CASE WHEN r.hidden_at IS NULL THEN r.title END, CASE WHEN r.hidden_at IS NULL THEN r.comment END,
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
    AND NOT public.review_hidden_for_me(r.id, r.client_id)
  ORDER BY r.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
$function$;
REVOKE ALL ON FUNCTION public.business_reviews(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_reviews(uuid, integer) TO authenticated;


DROP FUNCTION IF EXISTS public.driver_reviews(integer);
CREATE FUNCTION public.driver_reviews(p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, rating integer, comment text, created_on date, stars integer[], average numeric, total integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH mine AS (
    SELECT id, client_id, driver_rating, CASE WHEN hidden_at IS NULL THEN comment END AS comment, created_at
    FROM public.order_reviews WHERE driver_id = auth.uid() AND driver_rating IS NOT NULL
  )
  SELECT m.id, m.driver_rating::int, m.comment, m.created_at::date,
         (SELECT array_agg((SELECT count(*)::int FROM mine WHERE mine.driver_rating = s) ORDER BY s) FROM generate_series(1, 5) AS s),
         (SELECT round(avg(driver_rating), 2) FROM mine),
         (SELECT count(*)::int FROM mine)
  FROM mine m
  WHERE NOT public.review_hidden_for_me(m.id, m.client_id)
  ORDER BY m.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
$$;

CREATE OR REPLACE FUNCTION public.app_admin_review_reports(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (review_id uuid, business_name text, author_name text, title text, comment text, reasons text, reports integer, created_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, b.name::text, u.name::text, r.title::text, r.comment::text,
         string_agg(DISTINCT p.reason, ' · '), count(*)::int, min(p.created_at)
  FROM public.review_reports p
  JOIN public.order_reviews r ON r.id = p.review_id
  LEFT JOIN public.businesses b ON b.id = r.business_id
  LEFT JOIN public.users u ON u.id = r.client_id
  WHERE p.resolved_at IS NULL
  GROUP BY r.id, b.name, u.name, r.title, r.comment
  ORDER BY min(p.created_at)
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100)) OFFSET greatest(0, coalesce(p_offset, 0));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_resolve_review_report(p_review_id uuid, p_remove boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.review_reports SET resolved_at = now() WHERE review_id = p_review_id AND resolved_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya resuelto';
  END IF;
  IF p_remove THEN
    UPDATE public.order_reviews SET hidden_at = now() WHERE id = p_review_id;
  END IF;
  PERFORM public.admin_log(CASE WHEN p_remove THEN 'review_removed' ELSE 'review_report_dismissed' END, 'review', p_review_id::text, '{}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.report_review(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_review(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.block_review_author(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_review_author(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.driver_reviews(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_reviews(integer) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_review_reports(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_review_reports(integer, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_resolve_review_report(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_review_report(uuid, boolean) TO authenticated;

-- Filtro de groserías (misma regla 1.2): la reseña no se publica. Lista corta a propósito;
-- lo que se escape se atiende con los reportes.
CREATE OR REPLACE FUNCTION public.has_bad_words(p_text text) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT translate(lower(coalesce(p_text, '')), 'áéíóúüÁÉÍÓÚÜñÑ', 'aeiouuaeiouunn')
         ~ '\m(put(a|o|as|os|iza|azo)|hijueputa|hdp|ptm|vergas?|verg(a|u)(zo|da|iza)|vergon(a|es|as)?|pendej\w*|ching(a|as|an|ar|ada|adas|ado|ados|ue|ues|uen|aderas?|adazo|on|ona|ones|onas)|cabron\w*|culer\w*|culos?|mierd\w*|mamon(a|es|as)?|mamada\w*|pinches?|jot(o|os)|maricon\w*|zorra|ojete\w*|idiota\w*|imbecil\w*|estupid(o|a|os|as|ez)|fuck\w*|shit\w*|bitch\w*|asshole\w*)\M'
$$;

CREATE OR REPLACE FUNCTION public.order_reviews_check_words() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF public.has_bad_words(concat_ws(' ', NEW.title, NEW.comment)) THEN
    RAISE EXCEPTION 'Tu reseña tiene palabras ofensivas. Cámbiala para publicarla.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_reviews_check_words ON public.order_reviews;
CREATE TRIGGER order_reviews_check_words
  BEFORE INSERT OR UPDATE OF title, comment ON public.order_reviews
  FOR EACH ROW EXECUTE FUNCTION public.order_reviews_check_words();

NOTIFY pgrst, 'reload schema';
