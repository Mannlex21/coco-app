-- Avisos push del administrador: a todos, a uno o varios roles, o a un usuario en concreto.
-- Reutiliza send_push (que llama a la función send-push con el secreto de Vault) y deja huella
-- en admin_audit_log. Devuelve cuántos usuarios con al menos un dispositivo registrado lo recibirán.
--
-- p_audience: 'all' | 'roles' | 'user'
--   roles → p_roles con valores de client / driver / business (rol presente en user_roles, sin mirar estado).
--   user  → p_user (uuid de la cuenta).
-- Se excluyen las cuentas suspendidas.
CREATE OR REPLACE FUNCTION public.app_admin_send_push(
  p_audience text, p_roles text[], p_user uuid, p_title text, p_body text
) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ids uuid[];
  title text := btrim(coalesce(p_title, ''));
  body text := btrim(coalesce(p_body, ''));
BEGIN
  PERFORM public.assert_admin();

  IF char_length(title) < 1 OR char_length(title) > 60 THEN
    RAISE EXCEPTION 'El título debe tener entre 1 y 60 caracteres';
  END IF;
  IF char_length(body) < 1 OR char_length(body) > 240 THEN
    RAISE EXCEPTION 'El mensaje debe tener entre 1 y 240 caracteres';
  END IF;

  IF p_audience = 'all' THEN
    SELECT array_agg(DISTINCT t.user_id) INTO ids
    FROM public.push_tokens t JOIN public.users u ON u.id = t.user_id
    WHERE coalesce(u.status, 'active') = 'active';
  ELSIF p_audience = 'roles' THEN
    IF p_roles IS NULL OR cardinality(p_roles) = 0 OR NOT (p_roles <@ ARRAY['client', 'driver', 'business']) THEN
      RAISE EXCEPTION 'Elige al menos un rol válido';
    END IF;
    SELECT array_agg(DISTINCT t.user_id) INTO ids
    FROM public.push_tokens t
    JOIN public.users u ON u.id = t.user_id
    JOIN public.user_roles r ON r.user_id = t.user_id AND r.role = ANY (p_roles)
    WHERE coalesce(u.status, 'active') = 'active';
  ELSIF p_audience = 'user' THEN
    IF p_user IS NULL THEN
      RAISE EXCEPTION 'Elige el usuario';
    END IF;
    SELECT array_agg(DISTINCT t.user_id) INTO ids
    FROM public.push_tokens t WHERE t.user_id = p_user;
  ELSE
    RAISE EXCEPTION 'Destinatario no válido';
  END IF;

  ids := coalesce(ids, ARRAY[]::uuid[]);
  IF cardinality(ids) > 0 THEN
    PERFORM public.send_push(ids, title, body, jsonb_build_object('type', 'admin_notice'));
  END IF;

  PERFORM public.admin_log(
    'push_broadcast', 'push', p_user::text,
    jsonb_build_object('audience', p_audience, 'roles', p_roles, 'title', title, 'recipients', cardinality(ids))
  );
  RETURN cardinality(ids);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_send_push(text, text[], uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_send_push(text, text[], uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
