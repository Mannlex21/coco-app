-- Bandeja de notificaciones: cada aviso que send_push manda también queda guardado para que el
-- usuario lo vea dentro de la app (aunque el push no llegue o esté desactivado en el teléfono).
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type       text,
  title      text NOT NULL,
  body       text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_notifications_user_idx ON public.user_notifications (user_id, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_notifications_select ON public.user_notifications;
CREATE POLICY user_notifications_select ON public.user_notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());
-- Solo se puede marcar como leída (el resto de columnas no se concede) o borrar.
DROP POLICY IF EXISTS user_notifications_update ON public.user_notifications;
CREATE POLICY user_notifications_update ON public.user_notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS user_notifications_delete ON public.user_notifications;
CREATE POLICY user_notifications_delete ON public.user_notifications FOR DELETE TO authenticated
  USING (user_id = auth.uid());
REVOKE ALL ON public.user_notifications FROM anon, authenticated;
GRANT SELECT, DELETE ON public.user_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.user_notifications TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_notifications') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
  END IF;
END $$;

-- send_push: guarda el aviso en la bandeja de quien lo tenga activo y, si el push está
-- configurado en Vault, también lo envía.
CREATE OR REPLACE FUNCTION public.send_push(
  p_user_ids uuid[], p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
  recipients uuid[];
BEGIN
  SELECT coalesce(array_agg(u.id), ARRAY[]::uuid[]) INTO recipients
  FROM public.users u
  WHERE u.id = ANY (p_user_ids)
    AND coalesce((u.notification_prefs ->> (p_data ->> 'type'))::boolean, true);
  IF cardinality(recipients) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.user_notifications (user_id, type, title, body, data)
  SELECT r, p_data ->> 'type', p_title, p_body, coalesce(p_data, '{}'::jsonb)
  FROM unnest(recipients) AS r;

  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';
  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Push no configurado: faltan push_function_url / push_function_secret en Vault';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := jsonb_build_object(
      'user_ids', to_jsonb(recipients), 'title', p_title, 'body', p_body, 'data', p_data
    )
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'send_push fallo: %', SQLERRM;
END $$;

-- Avisos de más de 60 días se borran solos.
SELECT cron.schedule('purge-old-notifications', '17 3 * * *',
  $$DELETE FROM public.user_notifications WHERE created_at < now() - interval '60 days'$$);

NOTIFY pgrst, 'reload schema';
