-- Solicitudes de eliminación de cuenta enviadas desde la web (coco.mannlex21.dev/eliminar-cuenta).
-- La web escribe con la clave anon: solo puede INSERTAR (no leer). Las atiende el administrador a mano
-- (confirma el titular por correo y borra la cuenta); se consultan en el panel de Supabase.
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (char_length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  app text NOT NULL CHECK (app IN ('client', 'business', 'driver')),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  handled_note text
);

-- Una sola solicitud pendiente por correo y app (frena duplicados y spam).
CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_pending_uq
  ON public.account_deletion_requests (lower(email), app) WHERE status = 'pending';

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.account_deletion_requests TO anon;

DROP POLICY IF EXISTS "web puede registrar solicitudes" ON public.account_deletion_requests;
CREATE POLICY "web puede registrar solicitudes" ON public.account_deletion_requests
  FOR INSERT TO anon
  WITH CHECK (status = 'pending' AND handled_at IS NULL AND handled_note IS NULL);
