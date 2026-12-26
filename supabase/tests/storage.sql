-- La limpieza solo marca archivos que ningún dato usa, y una devolución hecha fuera de la app se avisa. No deja datos
-- (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/storage.sql
BEGIN;
DO $$
DECLARE
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  o uuid;
  root text := 'merchants/' || b || '/products/';
  url text;
  found text[];
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (b, 'b@prueba.local', '{"role":"business"}'), (c, 'c@prueba.local', '{}'), (adm, 'adm@prueba.local', '{}');
  INSERT INTO public.user_roles (user_id, role) VALUES (adm, 'admin') ON CONFLICT DO NOTHING;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen")
  VALUES (b, b, 'B', 'x', '7830000001', 'active', now(), true);
  ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
  ALTER TABLE public.orders DISABLE TRIGGER orders_require_items;
  ALTER TABLE public.orders DISABLE TRIGGER orders_price;

  -- En uso: en una dirección pública con «?v=», en una lista y como ruta privada.
  url := 'https://x.supabase.co/storage/v1/object/public/coco-media/' || root;
  INSERT INTO public.products (business_id, name, price, image_url, extra_images)
  VALUES (b, 'P', 10, url || 'main.jpg?v=2', ARRAY[url || 'extra.jpg']);
  UPDATE public.users SET avatar_url = 'customers/' || c || '/avatar/a.jpg' WHERE id = c;

  INSERT INTO storage.objects (bucket_id, name, created_at, updated_at)
  SELECT bucket, name, now() - age, now() - age FROM (VALUES
    ('coco-media', root || 'main.jpg', interval '30 days'),
    ('coco-media', root || 'extra.jpg', interval '30 days'),
    ('coco-private', 'customers/' || c || '/avatar/a.jpg', interval '30 days'),
    ('coco-media', root || 'replaced.jpg', interval '3 days'),
    ('coco-private', 'customers/' || c || '/attachments/1/item.pdf', interval '3 days'),
    ('coco-media', root || 'just-uploaded.jpg', interval '1 hour'),
    ('coco-media', 'marca/logo.png', interval '30 days')
  ) f(bucket, name, age);

  SELECT array_agg(f.path ORDER BY f.path) INTO found FROM public.orphan_files() f
  WHERE f.path LIKE '%' || b || '%' OR f.path LIKE '%' || c || '%' OR f.path LIKE 'marca/%';
  ASSERT found = ARRAY['customers/' || c || '/attachments/1/item.pdf', root || 'replaced.jpg'],
    'sobran o faltan archivos: ' || coalesce(array_to_string(found, ', '), 'ninguno');
  ASSERT NOT has_function_privilege('authenticated', 'public.orphan_files(integer)', 'execute'), 'la puede llamar la app';

  -- Devolución a mano en Mercado Pago: se avisa; la de Coco (pasa por refund_pending) no.
  INSERT INTO public.orders (business_id, client_id, kind, fulfillment, status, delivery_address_text, delivery_location,
    subtotal, delivery_cost, driver_fee, platform_fee, total, payment_method)
  VALUES (b, c, 'business', 'delivery', 'pending', 'x', '{"lat":20.9,"lng":-97.4}', 100, 0, 0, 0, 100, 'cash')
  RETURNING id INTO o;
  INSERT INTO public.order_payments (mp_payment_id, order_id, amount, status) VALUES
    ('manual', o, 100, 'approved'), ('propia', o, 100, 'refund_pending');
  UPDATE public.order_payments SET status = 'refunded' WHERE mp_payment_id = 'propia';
  ASSERT NOT EXISTS (SELECT 1 FROM public.user_notifications WHERE user_id = adm AND title = 'Devolución fuera de la app'),
    'aviso de una devolución de Coco';
  UPDATE public.order_payments SET status = 'refunded' WHERE mp_payment_id = 'manual';
  ASSERT EXISTS (SELECT 1 FROM public.user_notifications WHERE user_id = adm AND title = 'Devolución fuera de la app'),
    'sin aviso de la devolución a mano';
  RAISE NOTICE 'OK archivos sin uso y devolución a mano';
END $$;
ROLLBACK;
