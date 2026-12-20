-- Buscador de Inicio del cliente: negocios que venden o atienden algo que se llame como lo escrito (producto,
-- servicio o sección del catálogo), sin distinguir mayúsculas ni acentos. Devuelve hasta 3 nombres por negocio.
CREATE OR REPLACE FUNCTION public.search_text(p text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT translate(lower(btrim(coalesce(p, ''))), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun')
$$;

CREATE OR REPLACE FUNCTION public.client_search(p_term text)
  RETURNS TABLE (business_id uuid, matches text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH term AS (SELECT public.search_text(p_term) AS t),
  -- Lo mismo que se ve en la tienda: secciones activas y productos sin pausar.
  catalog AS (
    SELECT b.id AS business_id, s.name AS section, p.name AS product
    FROM public.client_directory() b
    JOIN public.sections s ON s.business_id = b.id AND s.is_available
    JOIN public.product_sections ps ON ps.section_id = s.id
    JOIN public.products p ON p.id = ps.product_id AND p.is_available
  ),
  names AS (
    SELECT c.business_id, c.product AS name FROM catalog c, term
    WHERE strpos(public.search_text(c.product), term.t) > 0
    UNION
    SELECT c.business_id, c.section FROM catalog c, term
    WHERE strpos(public.search_text(c.section), term.t) > 0
  )
  SELECT n.business_id, (array_agg(n.name ORDER BY n.name))[1:3]
  FROM names n, term
  WHERE length(term.t) >= 2
  GROUP BY n.business_id
$$;

REVOKE ALL ON FUNCTION public.search_text(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.client_search(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_search(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
