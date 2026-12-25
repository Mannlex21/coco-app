-- Reglas de la revisión de mandados, administración y catálogo (20200). No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/review.sql
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  sec uuid;
  own uuid;
  other uuid;
  opt uuid;
  o uuid;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (a, 'a@prueba.local', '{"role":"business"}'), (b, 'b@prueba.local', '{"role":"business"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at)
  VALUES (a, a, 'A', 'x', '7830000001', 'active', now()), (b, b, 'B', 'x', '7830000002', 'active', now());
  INSERT INTO public.sections (business_id, name) VALUES (a, 'Menú de A') RETURNING id INTO sec;
  INSERT INTO public.products (business_id, name, price) VALUES (a, 'De A', 10) RETURNING id INTO own;
  INSERT INTO public.products (business_id, name, price) VALUES (b, 'De B', 10) RETURNING id INTO other;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', b)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.product_sections (product_id, section_id) VALUES (other, sec);
    ASSERT false, 'B metió su producto en el menú de A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a)::text, true);
  INSERT INTO public.product_sections (product_id, section_id) VALUES (own, sec);
  -- El dueño sí cambia el precio de un extra; guardar sin cambiarlo no pide permiso.
  INSERT INTO public.modifier_options (business_id, name) VALUES (a, 'Queso') RETURNING id INTO opt;
  UPDATE public.modifier_options SET extra_price = 5 WHERE id = opt;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- Mandado soltado fuera de plazo: vuelve a tener tiempo y no se cancela solo.
  INSERT INTO public.orders (client_id, kind, status, errand_type, errand_description, errand_payment, pickup_address,
    delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total)
  SELECT a, 'errand', 'accepted', t.id, 'prueba', 'driver_advances', 'y', 'x', '{"lat":0,"lng":0}', 0, 50, 0, 50
  FROM public.errand_types t LIMIT 1
  RETURNING id INTO o;
  UPDATE public.orders SET status = 'assigned', expires_at = now() - interval '1 minute' WHERE id = o;
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  PERFORM public.expire_errands();
  ASSERT (SELECT status FROM public.orders WHERE id = o) = 'accepted', 'el mandado soltado se canceló';

  BEGIN
    UPDATE public.orders SET delivery_cost = 'NaN', total = 'NaN' WHERE id = o;
    ASSERT false, 'aceptó NaN';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  ASSERT pg_get_functiondef('public.app_admin_revenue(date, date)'::regprocedure) !~ 'updated_at\)::date', 'ingresos en UTC';
  RAISE NOTICE 'OK revisión';
END $$;
ROLLBACK;
