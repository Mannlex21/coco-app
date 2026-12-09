-- L-23: tokens muertos. Expo reporta `DeviceNotRegistered` casi siempre en los *recibos* (que se
-- consultan minutos después del envío), no en el ticket inmediato. La función send-push guarda el id de
-- cada ticket aceptado y, en el siguiente envío, revisa los recibos de los tickets con 15 min o más
-- y borra de `push_tokens` los dispositivos que ya no existen.
--
-- Solo la función (service_role) usa la tabla: RLS activada y sin políticas.
-- Reversible: DROP TABLE public.push_receipts_pending.

CREATE TABLE IF NOT EXISTS public.push_receipts_pending (
  ticket_id text PRIMARY KEY,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_receipts_pending_created_idx ON public.push_receipts_pending (created_at);
ALTER TABLE public.push_receipts_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_receipts_pending FROM PUBLIC, anon, authenticated;
