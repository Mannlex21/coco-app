-- Correccion de 20260101005800: el dueño ya no podia registrar su primer negocio. El INSERT ...
-- RETURNING evalua la politica SELECT sobre la fila recien creada, y can_read_business (funcion STABLE)
-- consulta businesses con una instantanea anterior al INSERT, asi que no la veia y la base respondia
-- "new row violates row-level security policy". El dueño y el admin se comprueban ahora directamente
-- en la politica (is_admin() es ejecutable por anon desde 20260101005810).
DROP POLICY IF EXISTS businesses_select ON public.businesses;
CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (
    status = 'active'
    OR auth.uid() = "ownerId"
    OR public.is_admin()
    OR public.can_read_business(id)
  );

NOTIFY pgrst, 'reload schema';
