-- Buscador de Inicio tolerante a errores de dedo (pg_trgm) y sin distinguir acentos ni mayúsculas (unaccent).
-- Busca en el nombre y la descripción del negocio, en sus productos y en sus secciones; devuelve un renglón por negocio
-- ordenado por relevancia (el nombre pesa más que la descripción). client_search queda para las versiones viejas de la app.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

-- unaccent no es inmutable y los índices lo exigen: este envoltorio sí.
CREATE OR REPLACE FUNCTION public.fuzzy_text(p text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
  AS $$ SELECT lower(extensions.unaccent('extensions.unaccent'::regdictionary, btrim(coalesce(p, '')))) $$;

-- 1 si el texto empieza con lo buscado, 0.9 si lo contiene; si no, el parecido (palabra suelta dentro de un nombre largo o letra de más).
-- Con menos de 3 letras solo cuenta lo que contiene.
CREATE OR REPLACE FUNCTION public.fuzzy_score(p_term text, p_text text) RETURNS real
  LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
  AS $$
  SELECT (CASE
    WHEN p_text = '' OR p_term = '' THEN 0
    WHEN strpos(p_text, p_term) = 1 THEN 1.0
    WHEN strpos(p_text, p_term) > 1 THEN 0.9
    WHEN length(p_term) < 3 THEN 0
    ELSE greatest(extensions.word_similarity(p_term, p_text), extensions.similarity(p_term, p_text))
  END)::real
$$;

CREATE INDEX IF NOT EXISTS businesses_name_trgm ON public.businesses USING gin (public.fuzzy_text(name) extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS businesses_description_trgm ON public.businesses USING gin (public.fuzzy_text(description) extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_name_trgm ON public.products USING gin (public.fuzzy_text(name) extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_description_trgm ON public.products USING gin (public.fuzzy_text(description) extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS sections_name_trgm ON public.sections USING gin (public.fuzzy_text(name) extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.search_businesses_and_products(p_term text)
  RETURNS TABLE (business_id uuid, score real, matches text[])
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t text := public.fuzzy_text(p_term);
  -- Lo escrito como patrón LIKE (sin comodines propios): los índices trigram también aceleran «contiene».
  contains text := '%' || replace(replace(replace(public.fuzzy_text(p_term), '\', '\\'), '%', '\%'), '_', '\_') || '%';
BEGIN
  IF length(t) < 2 THEN
    RETURN;
  END IF;
  -- Umbral del operador <% (usa los índices): lo bastante bajo para «tacoos» → «tacos».
  PERFORM set_config('pg_trgm.word_similarity_threshold', '0.4', true);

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
    WHERE public.fuzzy_text(sc.name) LIKE contains OR public.fuzzy_text(sc.name) OPERATOR(extensions.<%) t
    UNION ALL
    SELECT sh.id, p.name, public.fuzzy_score(t, public.fuzzy_text(p.name)), 0.9::real
    FROM shown sh
    JOIN public.sections sc ON sc.business_id = sh.id AND sc.is_available
    JOIN public.product_sections ps ON ps.section_id = sc.id
    JOIN public.products p ON p.id = ps.product_id AND p.is_available
    WHERE public.fuzzy_text(p.name) LIKE contains OR public.fuzzy_text(p.name) OPERATOR(extensions.<%) t
    UNION ALL
    SELECT sh.id, p.name, public.fuzzy_score(t, public.fuzzy_text(p.description)), 0.45::real
    FROM shown sh
    JOIN public.sections sc ON sc.business_id = sh.id AND sc.is_available
    JOIN public.product_sections ps ON ps.section_id = sc.id
    JOIN public.products p ON p.id = ps.product_id AND p.is_available
    WHERE public.fuzzy_text(p.description) LIKE contains OR public.fuzzy_text(p.description) OPERATOR(extensions.<%) t
  ),
  per_label AS (
    SELECT h.bid, h.label, max(h.r * h.w) AS s FROM hits h WHERE h.r >= 0.4 GROUP BY h.bid, h.label
  )
  SELECT l.bid, max(l.s)::real,
         coalesce((array_agg(l.label ORDER BY l.s DESC, l.label) FILTER (WHERE l.label IS NOT NULL))[1:3], '{}'::text[])
  FROM per_label l
  GROUP BY l.bid
  ORDER BY max(l.s) DESC, l.bid;
END $$;

-- Buscadores del catálogo del negocio (productos y servicios, secciones, opciones y grupos de modificadores): devuelve los
-- ids que se parecen a lo escrito, del más al menos parecido. SECURITY INVOKER: las políticas de cada tabla siguen mandando.
CREATE OR REPLACE FUNCTION public.search_catalog_ids(p_business uuid, p_kind text, p_term text) RETURNS uuid[]
  LANGUAGE plpgsql STABLE SET search_path = ''
  AS $$
DECLARE
  t text := public.fuzzy_text(p_term);
  ids uuid[];
BEGIN
  IF length(t) < 1 THEN
    RETURN ARRAY[]::uuid[];
  END IF;

  IF p_kind = 'products' THEN
    SELECT coalesce(array_agg(x.id ORDER BY x.s DESC), ARRAY[]::uuid[]) INTO ids FROM (
      SELECT p.id, greatest(public.fuzzy_score(t, public.fuzzy_text(p.name)), 0.5 * public.fuzzy_score(t, public.fuzzy_text(p.description))) AS s,
             greatest(public.fuzzy_score(t, public.fuzzy_text(p.name)), public.fuzzy_score(t, public.fuzzy_text(p.description))) AS r
      FROM public.products p WHERE p.business_id = p_business) x WHERE x.r >= 0.4;
  ELSIF p_kind = 'sections' THEN
    SELECT coalesce(array_agg(x.id ORDER BY x.s DESC), ARRAY[]::uuid[]) INTO ids FROM (
      SELECT p.id, greatest(public.fuzzy_score(t, public.fuzzy_text(p.name)), 0.5 * public.fuzzy_score(t, public.fuzzy_text(p.description))) AS s,
             greatest(public.fuzzy_score(t, public.fuzzy_text(p.name)), public.fuzzy_score(t, public.fuzzy_text(p.description))) AS r
      FROM public.sections p WHERE p.business_id = p_business) x WHERE x.r >= 0.4;
  ELSIF p_kind = 'modifier_options' THEN
    SELECT coalesce(array_agg(x.id ORDER BY x.s DESC), ARRAY[]::uuid[]) INTO ids FROM (
      SELECT p.id, public.fuzzy_score(t, public.fuzzy_text(p.name)) AS s
      FROM public.modifier_options p WHERE p.business_id = p_business) x WHERE x.s >= 0.4;
  ELSIF p_kind = 'modifier_groups' THEN
    SELECT coalesce(array_agg(x.id ORDER BY x.s DESC), ARRAY[]::uuid[]) INTO ids FROM (
      SELECT p.id, greatest(public.fuzzy_score(t, public.fuzzy_text(p.name)), public.fuzzy_score(t, public.fuzzy_text(p.internal_name))) AS s
      FROM public.modifier_groups p WHERE p.business_id = p_business) x WHERE x.s >= 0.4;
  ELSE
    RAISE EXCEPTION 'Catálogo desconocido: %', p_kind;
  END IF;
  RETURN ids;
END $$;

-- fuzzy_text y fuzzy_score son puras y las usan los índices y las consultas del negocio: quedan ejecutables.
REVOKE ALL ON FUNCTION public.search_catalog_ids(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_catalog_ids(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.search_businesses_and_products(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_businesses_and_products(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
