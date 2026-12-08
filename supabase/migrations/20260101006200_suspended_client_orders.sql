-- Un cliente suspendido seguia pudiendo crear pedidos por API (la suspension solo se aplicaba en la app).
-- La base rechaza ahora todo pedido nuevo de una cuenta que no este activa.
CREATE OR REPLACE FUNCTION public.orders_require_active_client() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND coalesce(u.status, 'active') = 'active') THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_require_active_client() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_require_active_client ON public.orders;
CREATE TRIGGER orders_require_active_client BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_require_active_client();
