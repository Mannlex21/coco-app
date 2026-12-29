-- Control de visitas (22600): solo el administrador. No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/prospects.sql
BEGIN;
DO $$
DECLARE
  admin uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  cat text := (SELECT id FROM public.business_categories LIMIT 1);
  place uuid;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (admin, 'admin-visita@prueba.local', '{"role":"client","name":"Admin"}'),
    (other, 'otro-visita@prueba.local', '{"role":"client","name":"Otro"}');
  UPDATE public.users SET role = 'admin' WHERE id = admin;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
  INSERT INTO public.prospects (name, category_id, location, status)
  VALUES ('Tacos', cat, '{"lat":21.9,"lng":-105.3}', 'pending') RETURNING id INTO place;
  ASSERT (SELECT visited_at FROM public.prospects WHERE id = place) IS NULL, 'por visitar no tiene fecha';
  UPDATE public.prospects SET status = 'accepted' WHERE id = place;
  ASSERT (SELECT visited_at FROM public.prospects WHERE id = place) IS NOT NULL, 'la fecha se pone sola';

  BEGIN
    INSERT INTO public.prospects (name, category_id, location) VALUES ('Sin pin', cat, '{"lat":0,"lng":0}');
    RAISE EXCEPTION 'aceptó un pin vacío';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  ASSERT (SELECT count(*) FROM public.prospects) = 0, 'otro usuario no ve nada';
  BEGIN
    INSERT INTO public.prospects (name, category_id, location) VALUES ('Intruso', cat, '{"lat":21.9,"lng":-105.3}');
    RAISE EXCEPTION 'otro usuario pudo escribir';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
END $$;
ROLLBACK;
