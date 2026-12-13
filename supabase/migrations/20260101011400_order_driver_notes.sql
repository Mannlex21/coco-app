-- Nota del cliente para el repartidor (envio a domicilio): el repartidor la ve al aceptar el pedido.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_notes text;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_driver_notes_len_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_driver_notes_len_check
  CHECK (driver_notes IS NULL OR char_length(driver_notes) <= 300);
