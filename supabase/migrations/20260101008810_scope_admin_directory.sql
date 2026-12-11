-- Alcance por municipio 1/4 (ajuste): el administrador está exento, también en el directorio del cliente
-- (ve todos los negocios activos con catálogo aunque no tenga dirección).
CREATE OR REPLACE FUNCTION public.client_directory() RETURNS SETOF public.businesses
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT b.* FROM public.businesses b
  WHERE b.status = 'active'
    AND (public.is_admin() OR public.business_serves(b.id, public.user_scope_key(auth.uid())))
    AND b.id IN (SELECT public.business_ids_with_catalog())
  ORDER BY b."isOpen" DESC, b.name
$$;
REVOKE ALL ON FUNCTION public.client_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_directory() TO authenticated;

NOTIFY pgrst, 'reload schema';
