-- Un pedido de negocio sin articulos no se puede aceptar.
-- El cliente crea el pedido y luego sus articulos en dos pasos. Si el segundo falla (por ejemplo el
-- pedido minimo no se alcanza con los precios reales), el primero queda con el subtotal que mando el
-- cliente. Ese pedido huerfano no debe poder aceptarse ni cobrarse; expira solo en 10 minutos.

CREATE OR REPLACE FUNCTION public.orders_require_items() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.kind = 'business'
     AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = NEW.id) THEN
    RAISE EXCEPTION 'El pedido no tiene articulos';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_require_items() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_require_items ON public.orders;
CREATE TRIGGER orders_require_items BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'accepted')
  EXECUTE FUNCTION public.orders_require_items();
