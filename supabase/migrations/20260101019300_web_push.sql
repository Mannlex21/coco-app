-- Web push: el «token» de un navegador es su suscripción en JSON y send-push la manda por Web Push en vez de Expo.
-- Publicar ANTES la función send-push nueva: la anterior metería estas suscripciones en el envío a Expo, que rechaza
-- la petición entera.

ALTER TABLE public.push_tokens DROP CONSTRAINT IF EXISTS push_tokens_platform_check;
ALTER TABLE public.push_tokens ADD CONSTRAINT push_tokens_platform_check CHECK (platform IN ('android', 'ios', 'web'));

CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text, p_app text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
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
  INSERT INTO public.push_tokens (token, user_id, platform, app)
  VALUES (p_token, auth.uid(), p_platform, p_app)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
        app = coalesce(EXCLUDED.app, push_tokens.app), updated_at = now();

  DELETE FROM public.push_tokens
  WHERE user_id = auth.uid()
    AND token NOT IN (
      SELECT token FROM public.push_tokens WHERE user_id = auth.uid() ORDER BY updated_at DESC LIMIT 10
    );
END $$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text, text) TO authenticated;
