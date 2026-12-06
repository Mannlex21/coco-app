-- Aviso en tiempo real cuando a un repartidor le quitan un pedido.
-- Si el dueño libera el pedido de un repartidor propio (o lo reasigna), driver_id deja de ser el
-- suyo y la fila se vuelve ilegible para el: Realtime no avisa de filas que dejan de ser visibles,
-- asi que su lista conservaba el pedido hasta la recarga periodica. Se deja una senal en su propia
-- fila de driver_availability (ya legible por el y publicable en Realtime): orders_changed_at.

ALTER TABLE public.driver_availability ADD COLUMN IF NOT EXISTS orders_changed_at timestamptz;

CREATE OR REPLACE FUNCTION public.orders_notify_driver_removed() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  INSERT INTO public.driver_availability (driver_id, orders_changed_at)
  VALUES (OLD.driver_id, now())
  ON CONFLICT (driver_id) DO UPDATE SET orders_changed_at = now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_notify_driver_removed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_notify_driver_removed ON public.orders;
CREATE TRIGGER orders_notify_driver_removed AFTER UPDATE OF driver_id ON public.orders
  FOR EACH ROW
  WHEN (OLD.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id)
  EXECUTE FUNCTION public.orders_notify_driver_removed();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'driver_availability') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_availability;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
