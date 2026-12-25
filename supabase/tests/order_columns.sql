-- Qué puede escribir un usuario en un pedido (20400). No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/order_columns.sql
BEGIN;
DO $$
DECLARE
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  o uuid;
  col text;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (b, 'b@prueba.local', '{"role":"business"}'), (c, 'c@prueba.local', '{}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen")
  VALUES (b, b, 'B', 'x', '7830000001', 'active', now(), true);
  ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
  ALTER TABLE public.orders DISABLE TRIGGER orders_require_items;
  ALTER TABLE public.orders DISABLE TRIGGER orders_require_open_business;
  INSERT INTO public.orders (business_id, client_id, kind, fulfillment, status, delivery_address_text, delivery_location,
    subtotal, delivery_cost, platform_fee, total)
  VALUES (b, c, 'business', 'delivery', 'pending', 'x', '{"lat":0,"lng":0}', 100, 0, 0, 100) RETURNING id INTO o;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  FOREACH col IN ARRAY ARRAY['free_shipping = true', 'shipping_sponsor = ''coco''', 'attachment_path = ''x''',
    'delivered_at = now()', 'card_amount = 1', 'needs_review = false'] LOOP
    BEGIN
      EXECUTE format('UPDATE public.orders SET %s WHERE id = %L', col, o);
      ASSERT false, 'el negocio pudo escribir: ' || col;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  -- Lo que sí hacen las apps.
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET status = 'cancelled', cancellation_reason = 'prueba' WHERE id = o;
  ASSERT (SELECT status FROM public.orders WHERE id = o) = 'cancelled', 'no se pudo cancelar';
  RESET ROLE;
  RAISE NOTICE 'OK columnas de pedidos';
END $$;
ROLLBACK;
