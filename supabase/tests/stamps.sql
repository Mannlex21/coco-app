-- Tarjeta de sellos: ganar, canjear, devolver y la cuota de Coco antes del premio. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/stamps.sql
BEGIN;
-- La zona del cliente no es parte de esta prueba.
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
-- Pedido como lo manda la app: el cliente inserta el pedido y luego sus artículos.
CREATE FUNCTION pg_temp.buy(biz uuid, client uuid, amount numeric, reward boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE o uuid := gen_random_uuid(); prod uuid;
BEGIN
  SELECT id INTO prod FROM public.products WHERE business_id = biz AND price = amount LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.orders (id, business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, use_reward, stamp_discount)
  VALUES (o, biz, client, 'pickup', 'Calle 1', '{"lat":0,"lng":0}', amount, 0, 0, amount, 'pending', reward, 999);
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, product_name, selected_modifiers)
  VALUES (o, prod, 1, amount, 'x', '[]');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN o;
END $f$;
CREATE FUNCTION pg_temp.finish(o uuid, state text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET status = state, cancelled_by = CASE WHEN state = 'cancelled' THEN 'business' END WHERE id = o;
END $f$;
CREATE FUNCTION pg_temp.cards(client uuid, biz uuid) RETURNS jsonb LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', client)::text, true);
  RETURN public.my_stamp_cards(biz) -> 0;
END $f$;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); biz uuid := gen_random_uuid();
  cut uuid; o uuid; row record; card jsonb;
BEGIN
  UPDATE public.platform_settings SET value = CASE key
    WHEN 'fee_order_fixed' THEN 0 WHEN 'fee_order_percent' THEN 4 WHEN 'fee_order_max' THEN 15
    WHEN 'fee_free_orders' THEN 0 WHEN 'launch_free_months' THEN 0 WHEN 'service_min_deposit' THEN 0 ELSE value END;
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (own, 'dueno@sellos.test', '{"role":"business","name":"Dueño"}'),
    (cli, 'cliente@sellos.test', '{"role":"client","name":"Cliente"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "createdAt", fulfillment_modes, "isOpen", service_places, deposit_required)
  VALUES (biz, own, 'Sellos', 'Calle 1', '7830000000', 'active', now() - interval '1 year', now() - interval '1 year', ARRAY['pickup','delivery','service'], true, ARRAY['at_business'], false);
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'Chico', 50), (biz, 'Combo', 200);
  INSERT INTO public.products (business_id, name, price, kind, duration_minutes) VALUES (biz, 'Corte', 150, 'service', 30) RETURNING id INTO cut;
  -- El dueño guarda su tarjeta y ve sus números; el cliente ni la lee ni la cambia.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.stamp_cards (business_id, active, stamps, min_purchase, reward_type, reward_amount)
  VALUES (biz, true, 3, 100, 'discount', 80)
  ON CONFLICT (business_id) DO UPDATE SET active = true;
  ASSERT (public.stamp_stats(biz)->>'clients')::int = 0, 'estadísticas del dueño';
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.stamp_cards SET reward_amount = 9999 WHERE business_id = biz;
  ASSERT NOT EXISTS (SELECT 1 FROM public.stamp_cards), 'el cliente lee las reglas directo';
  BEGIN
    PERFORM public.stamp_stats(biz);
    ASSERT false, 'el cliente vio las estadísticas';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.stamp_redeem(gen_random_uuid(), cli, biz, '{}', 100);
    ASSERT false, 'el cliente canjeó por su cuenta';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  ASSERT (public.my_stamp_cards(biz)->0->>'required')::int = 3, 'el cliente no ve la tarjeta';
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  ASSERT (SELECT reward_amount FROM public.stamp_cards WHERE business_id = biz) = 80, 'el cliente cambió el premio';

  -- Dos entregas cuentan; bajo el mínimo y cancelado no.
  PERFORM pg_temp.finish(pg_temp.buy(biz, cli, 200), 'delivered');
  PERFORM pg_temp.finish(pg_temp.buy(biz, cli, 200), 'delivered');
  PERFORM pg_temp.finish(pg_temp.buy(biz, cli, 50), 'delivered');
  PERFORM pg_temp.finish(pg_temp.buy(biz, cli, 200), 'cancelled');
  card := pg_temp.cards(cli, biz);
  ASSERT (card->>'stamps')::int = 2 AND (card->>'rewards')::int = 0, 'sellos tras 2 entregas: ' || card;
  -- Sin premio no se puede pedir usarlo.
  BEGIN
    PERFORM pg_temp.buy(biz, cli, 200, true);
    ASSERT false, 'canjeó sin premio';
  EXCEPTION WHEN raise_exception THEN RESET ROLE;
  END;
  PERFORM pg_temp.finish(pg_temp.buy(biz, cli, 200), 'delivered');
  card := pg_temp.cards(cli, biz);
  ASSERT (card->>'stamps')::int = 0 AND (card->>'rewards')::int = 1 AND card->'reward'->>'label' = '$80 de descuento', 'premio: ' || card;

  -- Canje: el cliente no fija el monto; el subtotal queda entero. Cancelar devuelve el premio.
  o := pg_temp.buy(biz, cli, 200, true);
  SELECT subtotal, stamp_discount, total INTO row FROM public.orders WHERE id = o;
  ASSERT row.subtotal = 200 AND row.stamp_discount = 80 AND row.total = 120, format('canje: %s', row);
  ASSERT (pg_temp.cards(cli, biz)->>'rewards')::int = 0, 'el premio sigue libre';
  PERFORM pg_temp.finish(o, 'cancelled');
  ASSERT (pg_temp.cards(cli, biz)->>'rewards')::int = 1, 'el premio no regresó';

  -- La cuota de Coco va sobre lo vendido antes del premio (4 % de 200 = 8).
  o := pg_temp.buy(biz, cli, 200, true);
  PERFORM pg_temp.finish(o, 'delivered');
  SELECT total, platform_fee INTO row FROM public.orders WHERE id = o;
  ASSERT row.total = 120 AND row.platform_fee = 8, format('cuota antes del premio: %s', row);

  -- El cliente no toca el descuento de un pedido.
  o := pg_temp.buy(biz, cli, 200);
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
    SET LOCAL ROLE authenticated;
    UPDATE public.orders SET stamp_discount = 50 WHERE id = o;
    ASSERT false, 'el cliente escribió el descuento';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN RESET ROLE;
  END;

  -- Cita con premio de producto: descuenta el servicio regalado.
  DELETE FROM public.stamp_entries WHERE business_id = biz;
  INSERT INTO public.stamp_rewards (business_id, client_id, product_id, amount, label) VALUES (biz, cli, cut, 150, 'Corte gratis');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli, 'role', 'authenticated')::text, true);
  o := public.book_service(biz, jsonb_build_array(jsonb_build_object('product_id', cut, 'quantity', 2)),
         date_trunc('day', now()) + interval '2 days 18 hours', 'at_business', 'x', '{"lat":0,"lng":0}', NULL, NULL, true);
  SELECT subtotal, stamp_discount, total INTO row FROM public.orders WHERE id = o;
  ASSERT row.subtotal = 300 AND row.stamp_discount = 150 AND row.total = 150, format('cita: %s', row);

  RAISE NOTICE 'OK sellos';
END $$;
ROLLBACK;
