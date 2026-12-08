-- Un negocio cerrado o en pausa no recibe pedidos de envio ni de recoger.
-- La app ya lo impide, pero con el token del cliente se podia crear el pedido igual y el dueno lo recibia
-- con el negocio cerrado. Las citas no entran: se agendan a futuro y validan el horario de atencion.

CREATE OR REPLACE FUNCTION public.orders_require_open_business() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.kind = 'business' AND NEW.fulfillment IN ('delivery', 'pickup')
     AND NOT coalesce((SELECT b."isOpen" FROM public.businesses b WHERE b.id = NEW.business_id), true) THEN
    RAISE EXCEPTION 'El negocio está cerrado por ahora';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_require_open_business() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_require_open_business ON public.orders;
CREATE TRIGGER orders_require_open_business BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_require_open_business();
