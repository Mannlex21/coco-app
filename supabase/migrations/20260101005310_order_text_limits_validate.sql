-- Corrige 20260101005300: un CHECK NOT VALID tambien rechaza el UPDATE de una fila vieja que lo incumple.
-- Con filas de mas de 300 caracteres, el cron expire_pending_orders fallaba cada minuto al cancelarlas.
-- Se recortan esas filas y se valida la restriccion, para que ninguna fila vieja pueda bloquear un UPDATE.
UPDATE public.orders SET notes = left(notes, 300) WHERE char_length(notes) > 300;
UPDATE public.orders SET delivery_address_text = left(delivery_address_text, 300) WHERE char_length(delivery_address_text) > 300;
UPDATE public.orders SET cancellation_reason = left(cancellation_reason, 300) WHERE char_length(cancellation_reason) > 300;
ALTER TABLE public.orders VALIDATE CONSTRAINT orders_notes_len_check;
ALTER TABLE public.orders VALIDATE CONSTRAINT orders_address_len_check;
ALTER TABLE public.orders VALIDATE CONSTRAINT orders_cancel_reason_len_check;
