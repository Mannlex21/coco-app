-- Aviso push del administrador a varios usuarios: p_user (uno) pasa a p_users (uno o varios).
DROP FUNCTION IF EXISTS public.app_admin_send_push(text, text[], uuid, text, text);

CREATE OR REPLACE FUNCTION public.app_admin_send_push(
  p_audience text, p_roles text[], p_users uuid[], p_title text, p_body text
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
  ELSIF p_audience = 'users' THEN
    IF p_users IS NULL OR cardinality(p_users) = 0 THEN
      RAISE EXCEPTION 'Elige al menos un usuario';
    END IF;
    SELECT array_agg(DISTINCT t.user_id) INTO ids
    FROM public.push_tokens t WHERE t.user_id = ANY (p_users);
  ELSE
    RAISE EXCEPTION 'Destinatario no válido';
  END IF;

  ids := coalesce(ids, ARRAY[]::uuid[]);
  IF cardinality(ids) > 0 THEN
    PERFORM public.send_push(ids, title, body, jsonb_build_object('type', 'admin_notice'));
  END IF;

  PERFORM public.admin_log(
    'push_broadcast', 'push', NULL,
    jsonb_build_object('audience', p_audience, 'roles', p_roles, 'users', p_users, 'title', title, 'recipients', cardinality(ids))
  );
  RETURN cardinality(ids);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_send_push(text, text[], uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_send_push(text, text[], uuid[], text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
