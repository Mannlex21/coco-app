-- El token de avisos se borra con su sesión. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/session.sql
BEGIN;
DO $$
DECLARE
  u uuid := gen_random_uuid();
  phone uuid := gen_random_uuid();
  tablet uuid := gen_random_uuid();
  claims text;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (u, 'avisos@prueba.local', '{"role":"client","name":"Avisos"}');
  INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES (phone, u, now(), now()), (tablet, u, now(), now());

  claims := json_build_object('sub', u, 'session_id', phone)::text;
  PERFORM set_config('request.jwt.claims', claims, true);
  PERFORM public.register_push_token('ExponentPushToken[telefono]', 'android', 'client');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'session_id', tablet)::text, true);
  PERFORM public.register_push_token('ExponentPushToken[tableta]', 'android', 'client');

  DELETE FROM auth.sessions WHERE id = phone;
  ASSERT (SELECT array_agg(token) FROM public.push_tokens WHERE user_id = u) = ARRAY['ExponentPushToken[tableta]'],
    'al cerrar una sesión solo se borra su token';

  PERFORM set_config('request.jwt.claims', claims, true);
  PERFORM public.register_push_token('ExponentPushToken[telefono]', 'android', 'client');
  ASSERT (SELECT count(*) FROM public.push_tokens WHERE user_id = u) = 1, 'una sesión cerrada no registra token';

  -- El mismo teléfono vuelve a entrar: queda ligado a la sesión nueva.
  INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES (phone, u, now(), now());
  PERFORM public.register_push_token('ExponentPushToken[telefono]', 'android', 'client');
  ASSERT (SELECT session_id FROM public.push_tokens WHERE token = 'ExponentPushToken[telefono]') = phone, 'sesión ligada';
  RAISE NOTICE 'OK avisos por sesion';
END $$;
ROLLBACK;
