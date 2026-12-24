-- El token de avisos vive lo que viva su sesión: al cerrarse (salir, cambio de contraseña, cierre remoto) se borra
-- solo, aunque el teléfono ya no tenga permiso para hacerlo.
-- Aplicar solo cuando las apps que registran el token en cada inicio de sesión estén instaladas: las anteriores no
-- vuelven a registrarlo hasta reiniciarse y se quedarían sin avisos.
ALTER TABLE public.push_tokens ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS push_tokens_session_idx ON public.push_tokens (session_id);

CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text, p_app text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;
  -- Sesión ya cerrada con un acceso aún vigente (dura hasta una hora): ese equipo ya no debe recibir avisos.
  IF sid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id = sid) THEN
    RETURN;
  END IF;
  IF p_platform = 'web' THEN
    -- El servidor hará peticiones a esa dirección: solo los servicios de push de los navegadores.
    IF p_token IS NULL OR length(p_token) > 1000
       OR coalesce(p_token::jsonb ->> 'endpoint', '') !~
          '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
       OR p_token::jsonb #>> '{keys,p256dh}' IS NULL
       OR p_token::jsonb #>> '{keys,auth}' IS NULL THEN
      RAISE EXCEPTION 'Suscripción de notificaciones no válida';
    END IF;
  ELSIF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$' THEN
    RAISE EXCEPTION 'Token de notificaciones no válido';
  END IF;
  INSERT INTO public.push_tokens (token, user_id, platform, app, session_id)
  VALUES (p_token, auth.uid(), p_platform, p_app, sid)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, session_id = EXCLUDED.session_id,
        app = coalesce(EXCLUDED.app, push_tokens.app), updated_at = now();

  DELETE FROM public.push_tokens
  WHERE user_id = auth.uid()
    AND token NOT IN (
      SELECT token FROM public.push_tokens WHERE user_id = auth.uid() ORDER BY updated_at DESC LIMIT 10
    );
END $function$;

-- Los que ya quedaron huérfanos: cuentas sin ninguna sesión abierta.
DELETE FROM public.push_tokens t WHERE NOT EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id = t.user_id);
