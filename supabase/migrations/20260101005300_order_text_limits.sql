-- Limites de texto de los pedidos en la base. La app ya los aplica (notas del pedido 300, motivos 200),
-- pero un cliente con su token podia guardar textos de cualquier tamano.
-- NOT VALID: no revisa las filas existentes y si valida toda fila nueva o modificada.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_notes_len_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_notes_len_check
  CHECK (notes IS NULL OR char_length(notes) <= 300) NOT VALID;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_address_len_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_address_len_check
  CHECK (char_length(delivery_address_text) <= 300) NOT VALID;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_cancel_reason_len_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_cancel_reason_len_check
  CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 300) NOT VALID;
