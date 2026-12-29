-- Arreglos de la auditoría (migración 22800): hora de Nayarit, artículos una sola vez, límites de
-- códigos y devolución parcial. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/audit_fixes.sql
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid();
  biz uuid := gen_random_uuid(); prod uuid; ord uuid := gen_random_uuid();
  month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Mazatlan') AT TIME ZONE 'America/Mazatlan';
  debt numeric; i int;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']);
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'P', 10) RETURNING id INTO prod;

  -- El mes empieza a medianoche de Nayarit: media hora antes todavía es el mes pasado.
  INSERT INTO public.fee_free_uses (account_id, is_driver, created_at)
  VALUES (own, false, month_start - interval '30 minutes'), (own, false, month_start + interval '30 minutes');
  ASSERT public.fee_free_used(own, false) = 1, 'el mes no se corta con la hora de Nayarit';

  -- El pedido entra con todos sus renglones; después ya no se le agregan.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, biz, cli, 'x', '{"lat":0,"lng":0}', 20, 0, 0, 20, 'pending', 'pickup');
  INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers, note)
  VALUES (ord, prod, 'P', 1, 10, '[]', 'a'), (ord, prod, 'P', 1, 10, '[]', 'b');
  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers)
    VALUES (ord, prod, 'P', 1, 10, '[]');
    ASSERT false, 'se agregó un artículo a un pedido ya enviado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- Devolución parcial de un pago de adeudo: vuelve a deberse solo lo nuevo que se devolvió.
  PERFORM public.ledger_add(biz, NULL, 'platform_fee', 300, 'prueba');
  PERFORM public.billing_gateway_payment('p1', biz, NULL, 300);
  PERFORM public.billing_gateway_payment('p1', biz, NULL, 300, false, 50);
  ASSERT NOT public.billing_gateway_payment('p1', biz, NULL, 300, false, 50), 'el aviso repetido contó dos veces';
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = biz;
  ASSERT debt = 50, format('tras devolver 50 se debe %s', debt);
  PERFORM public.billing_gateway_payment('p1', biz, NULL, 300, false, 80);
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = biz;
  ASSERT debt = 80, format('tras devolver 80 en total se debe %s', debt);
  -- Devolución total después de la parcial: se debe el pago completo, no más.
  PERFORM public.billing_gateway_payment('p1', biz, NULL, 300, true);
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = biz;
  ASSERT debt = 300, format('tras devolver todo se debe %s', debt);

  -- El límite por IP no se evita inventando x-forwarded-for.
  DELETE FROM public.kitchen_screens WHERE business_id IS NULL;
  FOR i IN 1..11 LOOP
    PERFORM set_config('request.headers', json_build_object('cf-connecting-ip', '203.0.113.7', 'x-forwarded-for', '10.0.0.' || i)::text, true);
    BEGIN
      PERFORM public.kitchen_screen_new();
      ASSERT i <= 10, 'una sola IP pasó el límite';
    EXCEPTION WHEN raise_exception THEN
      ASSERT i = 11, format('el límite saltó en el intento %s', i);
    END;
  END LOOP;
END $$;
ROLLBACK;
