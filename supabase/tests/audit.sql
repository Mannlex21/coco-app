-- Reglas de la auditoría (20000 y 20100) y del SQL pendiente. No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/audit.sql
BEGIN;
-- La zona de entrega no es lo que se prueba aquí (el ROLLBACK la restaura).
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
DO $$
DECLARE
  owner uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  client uuid := gen_random_uuid();
  biz uuid := gen_random_uuid();
  id text := '11111111-1111-1111-1111-111111111111';
  folder text;
  o uuid;
BEGIN
  -- Cada carpeta que las apps usan en el bucket privado tiene tipo; sin él la subida se rechaza.
  FOREACH folder IN ARRAY ARRAY['customers/%s/deposits', 'customers/%s/attachments', 'customers/%s/freight',
    'merchants/%s/refunds', 'merchants/%s/reports', 'merchants/%s/fees', 'drivers/%s/fees', 'drivers/%s/wait'] LOOP
    ASSERT public.private_media_kind(format(folder, id) || '/' || id || '/a.jpg') IS NOT NULL, 'carpeta sin tipo: ' || folder;
  END LOOP;

  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (owner, 'dueno@prueba.local', '{"role":"business","name":"Dueno"}'),
    (staff, 'empleado@prueba.local', '{"role":"business","name":"Empleado"}'),
    (client, 'cliente@prueba.local', '{"role":"client","name":"Cliente"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "createdAt", fulfillment_modes, "isOpen")
  VALUES (biz, owner, 'Prueba', 'Calle 1', '7830000000', 'active', now() - interval '1 year', now() - interval '1 year', ARRAY['pickup'], true);
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'Producto', 100);
  INSERT INTO public.business_staff (business_id, user_id, status, permissions) VALUES (biz, staff, 'active', '{"orders_view":true}');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff)::text, true);
  ASSERT NOT public.can_write_media('merchants/' || biz || '/products/a.jpg'), 'sin catálogo no escribe fotos';
  ASSERT public.can_write_media('merchants/' || staff || '/avatar/a.jpg'), 'su propia foto sí';
  UPDATE public.business_staff SET permissions = '{"catalog_edit":true}' WHERE user_id = staff;
  ASSERT public.can_write_media('merchants/' || biz || '/products/a.jpg'), 'con catálogo sí';
  ASSERT NOT public.can_write_media('merchants/' || biz || '/logo/a.jpg'), 'el logo es del dueño';
  ASSERT NOT public.can_write_media('merchants/' || biz || '/fees/x/a.jpg'), 'las cuotas son del dueño';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner)::text, true);
  ASSERT public.can_write_media('merchants/' || biz || '/logo/a.jpg'), 'el dueño sí';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', client)::text, true);
  ASSERT (SELECT email FROM public.my_profile()) = 'cliente@prueba.local', 'ficha propia';

  -- Como lo hace la app: con su sesión, primero el pedido y luego sus artículos. La fecha inventada no se respeta y
  -- el aviso sale con los artículos, no antes.
  SET LOCAL ROLE authenticated;
  INSERT INTO public.orders (business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, created_at, has_alcohol)
  VALUES (biz, client, 'pickup', 'Calle 1', '{"lat":0,"lng":0}', 100, 0, 0, 100, 'pending', now() + interval '1 year', true) RETURNING orders.id INTO o;
  RESET ROLE;
  ASSERT (SELECT created_at <= now() AND NOT has_alcohol FROM public.orders r WHERE r.id = o), 'fecha y alcohol los pone la base';
  ASSERT (SELECT count(*) FROM public.user_notifications n WHERE n.user_id = owner AND n.data->>'orderId' = o::text) = 0, 'sin artículos no avisa';
  SET LOCAL ROLE authenticated;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, product_name)
  SELECT o, p.id, 1, 100, p.name FROM public.products p WHERE p.business_id = biz;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, product_name)
  SELECT o, p.id, 1, 100, p.name FROM public.products p WHERE p.business_id = biz;
  RESET ROLE;
  ASSERT (SELECT count(*) FROM public.user_notifications n WHERE n.user_id = owner AND n.data->>'orderId' = o::text) = 1, 'un solo aviso';

  -- Tope por correo (registros) y por hora (bajas, que ya no admiten dos pendientes del mismo correo y app).
  BEGIN
    FOR i IN 1..4 LOOP
      INSERT INTO public.pre_registrations (kind, name, phone, city, email, business_name, postal_code)
      VALUES ('business', 'Ana', '783000000' || i, 'Tuxpan', CASE WHEN i = 4 THEN 'TOPE@prueba.local' ELSE 'tope@prueba.local' END, 'Local', '92800');
      ASSERT i < 4, 'sin tope por correo';
    END LOOP;
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE '%demasiadas%', SQLERRM;
  END;
  FOR i IN 1..100 LOOP
    INSERT INTO public.account_deletion_requests (email, app) VALUES ('baja' || i || '@prueba.local', 'client');
  END LOOP;
  BEGIN
    INSERT INTO public.account_deletion_requests (email, app) VALUES ('baja101@prueba.local', 'client');
    ASSERT false, 'sin tope por hora';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE '%demasiadas%', SQLERRM;
  END;
  RAISE NOTICE 'OK reglas de auditoria';
END $$;

-- El pendiente aplica sin error y deja a los demás solo nombre, teléfono y foto.
\ir ../pendientes/privacidad_y_comprobantes.sql
DO $$
BEGIN
  ASSERT NOT has_column_privilege('authenticated', 'public.users', 'email', 'SELECT'), 'correo cerrado';
  ASSERT has_column_privilege('authenticated', 'public.users', 'phone', 'SELECT'), 'teléfono abierto';
  RAISE NOTICE 'OK pendiente de privacidad';
END $$;
ROLLBACK;
