-- Ofertas que se cierran en tiempo real.
-- Cuando otro repartidor toma un pedido (o el dueño lo cancela) las demas ofertas dejan de ser
-- visibles para quien las tenia, y Realtime no avisa de filas que dejan de ser visibles. Para que la
-- app las retire al instante, el pedido marca sus ofertas con closed_at: ese UPDATE si llega a cada
-- repartidor por order_offers (filtrado por driver_id). Si el pedido vuelve a quedar abierto
-- (el repartidor lo suelta, el dueño lo libera) se vuelve a abrir.
-- closed_at solo sirve de senal: driver_offers() sigue decidiendo por el estado del pedido.

ALTER TABLE public.order_offers ADD COLUMN IF NOT EXISTS closed_at timestamptz;

CREATE OR REPLACE FUNCTION public.orders_sync_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.order_offers
  SET closed_at = CASE WHEN NEW.status = 'accepted' AND NEW.driver_id IS NULL THEN NULL ELSE now() END
  WHERE order_id = NEW.id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_sync_offers() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_sync_offers ON public.orders;
CREATE TRIGGER orders_sync_offers AFTER UPDATE OF status, driver_id ON public.orders
  FOR EACH ROW
  WHEN (
    (OLD.status = 'accepted' AND OLD.driver_id IS NULL)
    IS DISTINCT FROM (NEW.status = 'accepted' AND NEW.driver_id IS NULL)
  )
  EXECUTE FUNCTION public.orders_sync_offers();

NOTIFY pgrst, 'reload schema';
