-- Ajuste de 20260101005600: el cliente solo muestra productos que estan dentro de una seccion activa
-- (useBusinessCatalog parte de `sections`), asi que un negocio con productos sueltos aparecia en el
-- listado y al abrirlo decia "Sin productos por ahora". business_ids_with_catalog ahora exige
-- producto disponible dentro de una seccion disponible.
CREATE OR REPLACE FUNCTION public.business_ids_with_catalog() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT DISTINCT s.business_id
  FROM public.sections s
  JOIN public.product_sections ps ON ps.section_id = s.id
  JOIN public.products p ON p.id = ps.product_id
  WHERE s.is_available AND p.is_available
$$;
REVOKE ALL ON FUNCTION public.business_ids_with_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_ids_with_catalog() TO authenticated;
NOTIFY pgrst, 'reload schema';
