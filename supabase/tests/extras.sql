-- Extras por grupo (una opción puede estar en varios) y directorio sin adeudos. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/extras.sql
BEGIN;
DO $$
DECLARE
  owner_id uuid := gen_random_uuid();
  client_id uuid := gen_random_uuid();
  biz uuid; prod uuid; salsas uuid; extras uuid; chipotle uuid; queso uuid; o uuid;
  saved jsonb;
  failed boolean;

  -- extras pedidos -> lo que debe pasar
  picks jsonb;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (owner_id, 'dueno@prueba.local', '{"role":"business","name":"Dueño"}'),
    (client_id, 'cliente@prueba.local', '{"role":"client","name":"Cliente"}');
  INSERT INTO public.businesses ("ownerId", name, address, phone, status, fulfillment_modes, "isOpen")
  VALUES (owner_id, 'Prueba', 'Calle 1', '7830000000', 'active', ARRAY['pickup'], true) RETURNING id INTO biz;
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'Taco', 50) RETURNING id INTO prod;
  INSERT INTO public.modifier_groups (business_id, name, min_selectable, max_selectable) VALUES (biz, 'Salsas', 0, 1) RETURNING id INTO salsas;
  INSERT INTO public.modifier_groups (business_id, name, min_selectable, max_selectable) VALUES (biz, 'Extras', 1, 1) RETURNING id INTO extras;
  INSERT INTO public.modifier_options (business_id, name, extra_price) VALUES (biz, 'Chipotle', 5) RETURNING id INTO chipotle;
  INSERT INTO public.modifier_options (business_id, name, extra_price) VALUES (biz, 'Queso', 20) RETURNING id INTO queso;
  INSERT INTO public.modifier_group_options (group_id, option_id) VALUES (salsas, chipotle), (extras, chipotle), (extras, queso);
  INSERT INTO public.product_modifiers (product_id, modifier_group_id, position) VALUES (prod, salsas, 0), (prod, extras, 1);

  CREATE TEMP TABLE cases (label text, picks jsonb, ok boolean) ON COMMIT DROP;
  INSERT INTO cases VALUES
    ('con grupo: chipotle de salsas y queso', format('[{"name":"Chipotle","group":"%s"},{"name":"Queso","group":"%s"}]', salsas, extras)::jsonb, true),
    ('con grupo: chipotle en los dos', format('[{"name":"Chipotle","group":"%s"},{"name":"Chipotle","group":"%s"}]', salsas, extras)::jsonb, true),
    ('app anterior: chipotle y queso', '[{"name":"Chipotle"},{"name":"Queso"}]', true),
    ('app anterior: solo chipotle cubre el grupo obligatorio', '[{"name":"Chipotle"}]', true),
    ('falta el grupo obligatorio', format('[{"name":"Chipotle","group":"%s"}]', salsas)::jsonb, false),
    ('dos en un grupo de máximo uno', format('[{"name":"Chipotle","group":"%s"},{"name":"Queso","group":"%s"}]', extras, extras)::jsonb, false),
    ('opción que no está en ese grupo', format('[{"name":"Queso","group":"%s"}]', salsas)::jsonb, false);

  FOR picks, failed IN SELECT c.picks, NOT c.ok FROM cases c LOOP
    PERFORM set_config('request.jwt.claims', '', true);
    INSERT INTO public.orders (business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status)
    VALUES (biz, client_id, 'pickup', 'Calle 1', '{"lat":0,"lng":0}', 0, 0, 0, 0, 'pending') RETURNING id INTO o;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', client_id)::text, true);
    BEGIN
      INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, selected_modifiers)
      VALUES (o, prod, 1, 0, picks);
      ASSERT NOT failed, format('debía rechazarse: %s', picks);
    EXCEPTION WHEN raise_exception THEN
      ASSERT failed, format('%s -> %s', picks, SQLERRM);
    END;
  END LOOP;

  -- El precio lo pone la base y el extra guarda su grupo.
  SELECT i.selected_modifiers INTO saved FROM public.order_items i
    JOIN public.orders x ON x.id = i.order_id
   WHERE x.business_id = biz AND i.selected_modifiers @> '[{"name":"Queso"}]' LIMIT 1;
  ASSERT saved @> format('[{"name":"Queso","price":20,"group":"%s"}]', extras)::jsonb, saved::text;

  -- Directorio del cliente: el negocio sale, sus adeudos no.
  PERFORM set_config('request.jwt.claims', '', true);
  -- El directorio solo lista negocios con catálogo.
  WITH sec AS (INSERT INTO public.sections (business_id, name) VALUES (biz, 'Menú') RETURNING id)
  INSERT INTO public.product_sections (product_id, section_id) SELECT prod, id FROM sec;
  PERFORM public.ledger_add(biz, NULL, 'platform_fee', 100, 'prueba');
  INSERT INTO public.user_roles (user_id, role) VALUES (client_id, 'admin') ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', client_id)::text, true);
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = biz) = 100, 'el saldo de prueba no se guardó';
  ASSERT (SELECT "weeklyDebt" = 0 AND "paymentDeadline" IS NULL AND name = 'Prueba' FROM public.client_directory() WHERE id = biz),
    'el directorio debe entregar el negocio sin adeudos';
  -- Los adeudos no se leen directo; cualquier otra columna sí (una nueva sin GRANT rompería las apps).
  ASSERT (SELECT array_agg(column_name::text ORDER BY column_name) FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'businesses'
             AND NOT has_column_privilege('authenticated', 'public.businesses', column_name, 'SELECT'))
    = ARRAY['lastPaymentDate', 'paymentDeadline', 'weeklyDebt'], 'permisos de lectura de businesses';
  RAISE NOTICE 'OK extras y directorio';
END $$;
ROLLBACK;
