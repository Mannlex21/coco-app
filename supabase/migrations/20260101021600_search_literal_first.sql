-- Buscador del cliente: lo que contiene lo escrito manda; el parecido solo cuando nada lo contiene. Sirve con las apps actuales.
CREATE OR REPLACE FUNCTION public.search_businesses_and_products(p_term text)
 RETURNS TABLE(business_id uuid, score real, matches text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  t text := public.fuzzy_text(p_term);
  -- Lo escrito como patrón LIKE (sin comodines propios): los índices trigram también aceleran «contiene».
  contains text := '%' || replace(replace(replace(public.fuzzy_text(p_term), '\', '\\'), '%', '\%'), '_', '\_') || '%';
BEGIN
  IF length(t) < 2 THEN
    RETURN;
  END IF;
  -- Umbral del operador <% (usa los índices): «tacoos» → «tacos» sí; con 0.4, «pizz» traía todo lo que empieza con «pi».
  PERFORM set_config('pg_trgm.word_similarity_threshold', '0.5', true);

  RETURN QUERY
  WITH shown AS (
    -- Solo los negocios que el cliente ve (su municipio).
    SELECT d.id, d.name, d.description FROM public.client_directory() d
  ),
  -- r = qué tanto se parece lo escrito al texto (0 a 1); w = cuánto pesa ese texto: el nombre más que la descripción.
  hits AS (
    SELECT sh.id AS bid, NULL::text AS label, public.fuzzy_score(t, public.fuzzy_text(sh.name)) AS r, 1.0::real AS w
    FROM shown sh
    UNION ALL
    SELECT sh.id, NULL, public.fuzzy_score(t, public.fuzzy_text(sh.description)), 0.5::real
    FROM shown sh
    UNION ALL
    -- Lo mismo que se ve en la tienda: secciones activas y productos sin pausar.
    SELECT sh.id, sc.name, public.fuzzy_score(t, public.fuzzy_text(sc.name)), 0.8::real
    FROM shown sh
    JOIN public.sections sc ON sc.business_id = sh.id AND sc.is_available
    WHERE public.fuzzy_text(sc.name) LIKE contains OR t OPERATOR(extensions.<%) public.fuzzy_text(sc.name)
    UNION ALL
    SELECT sh.id, p.name, public.fuzzy_score(t, public.fuzzy_text(p.name)), 0.9::real
    FROM shown sh
    JOIN public.sections sc ON sc.business_id = sh.id AND sc.is_available
    JOIN public.product_sections ps ON ps.section_id = sc.id
    JOIN public.products p ON p.id = ps.product_id AND p.is_available
    WHERE public.fuzzy_text(p.name) LIKE contains OR t OPERATOR(extensions.<%) public.fuzzy_text(p.name)
    UNION ALL
    SELECT sh.id, p.name, public.fuzzy_score(t, public.fuzzy_text(p.description)), 0.45::real
    FROM shown sh
    JOIN public.sections sc ON sc.business_id = sh.id AND sc.is_available
    JOIN public.product_sections ps ON ps.section_id = sc.id
    JOIN public.products p ON p.id = ps.product_id AND p.is_available
    WHERE public.fuzzy_text(p.description) LIKE contains OR t OPERATOR(extensions.<%) public.fuzzy_text(p.description)
  ),
  per_label AS (
    -- Si algo contiene lo escrito (0.9 o 1), solo eso; el parecido por errores de dedo es para cuando nada lo contiene.
    SELECT h.bid, h.label, max(h.r * h.w) AS s FROM hits h
    WHERE h.r >= CASE WHEN EXISTS (SELECT 1 FROM hits x WHERE x.r >= 0.9) THEN 0.9 ELSE 0.5 END
    GROUP BY h.bid, h.label
  )
  SELECT l.bid, max(l.s)::real,
         coalesce((array_agg(l.label ORDER BY l.s DESC, l.label) FILTER (WHERE l.label IS NOT NULL))[1:3], '{}'::text[])
  FROM per_label l
  GROUP BY l.bid
  ORDER BY max(l.s) DESC, l.bid;
END $function$;
