-- Buscador de admin (22500). No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/admin_search.sql
BEGIN;
DO $$
DECLARE
  admin uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (admin, 'admin-busca@prueba.local', '{"role":"client","name":"Zoila"}');
  UPDATE public.users SET role = 'admin' WHERE id = admin;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin)::text, true);
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, detail)
  VALUES (admin, 'setting', 'setting', 'zz_clave', '{"from":1,"to":2}'), (admin, 'banned_word', 'word', 'zz_palabra', '{}');

  ASSERT (SELECT count(*) FROM public.app_admin_audit(50, 0, 'zz_clave')) = 1, 'por clave';
  ASSERT (SELECT count(*) FROM public.app_admin_audit(50, 0, 'zoila')) = 2, 'por nombre';
  ASSERT (SELECT count(*) FROM public.app_admin_audit(50, 0, 'no-existe')) = 0, 'sin coincidencias';
  ASSERT (SELECT count(*) FROM public.app_admin_audit(50, 0, 'no-existe', ARRAY['banned_word'])) >= 1, 'por acción';
  ASSERT (SELECT count(*) FROM public.app_admin_audit()) >= 2, 'sin buscar, igual que antes';
  ASSERT (SELECT count(*) FROM public.app_admin_card_payments(50, 0, 'no-existe')) = 0, 'pagos';
  PERFORM public.app_admin_card_payments();
END $$;
ROLLBACK;
