-- Correccion de 20260101005600: la politica businesses_select llamaba is_admin(), que anon no puede
-- ejecutar, y la lectura anonima del catalogo fallaba con "permission denied for function is_admin".
-- can_read_business pasa a cubrir tambien al dueño y al admin, y se abre a anon (sin sesion devuelve
-- false, asi anon solo ve los negocios activos).
CREATE OR REPLACE FUNCTION public.can_read_business(p_business uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT auth.uid() IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business AND b."ownerId" = auth.uid())
    OR public.is_admin()
    OR EXISTS (SELECT 1 FROM public.orders o
               WHERE o.business_id = p_business AND (o.client_id = auth.uid() OR o.driver_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.business_drivers bd
               WHERE bd.business_id = p_business AND bd.driver_id = auth.uid())
  )
$$;
REVOKE ALL ON FUNCTION public.can_read_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_business(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS businesses_select ON public.businesses;
CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (status = 'active' OR public.can_read_business(id));

NOTIFY pgrst, 'reload schema';
