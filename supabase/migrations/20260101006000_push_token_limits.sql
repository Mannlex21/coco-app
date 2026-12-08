-- register_push_token sin limites: un usuario podia registrar cualquier cadena y un numero ilimitado
-- de tokens (cada pedido le enviaria un aviso a cada uno). Ahora solo se aceptan tokens de Expo y
-- cada cuenta conserva los 10 mas recientes (varios telefonos o reinstalaciones).
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$' THEN
    RAISE EXCEPTION 'Token de notificaciones no válido';
  END IF;
  INSERT INTO public.push_tokens (token, user_id, platform)
  VALUES (p_token, auth.uid(), p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now();

  DELETE FROM public.push_tokens
  WHERE user_id = auth.uid()
    AND token NOT IN (
      SELECT token FROM public.push_tokens WHERE user_id = auth.uid() ORDER BY updated_at DESC LIMIT 10
    );
END $$;
-- Limpieza de tokens que no son de Expo (basura de pruebas).
DELETE FROM public.push_tokens WHERE token !~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$';
