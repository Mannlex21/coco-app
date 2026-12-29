-- Alcohol apagado por defecto: solo un negocio autorizado lo publica y solo un mayor de edad lo pide. No deja datos.
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); biz uuid := gen_random_uuid();
  beer uuid := gen_random_uuid(); ord uuid := gen_random_uuid(); copy uuid;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']);

  -- El dueño no se autoriza solo ni publica alcohol sin permiso.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.businesses SET alcohol_allowed = true WHERE id = biz;
  BEGIN
    INSERT INTO public.products (business_id, name, price, is_alcohol) VALUES (biz, 'Cerveza', 30, true);
    ASSERT false, 'publicó alcohol sin permiso';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Tu negocio no tiene autorización%', SQLERRM;
  END;
  RESET ROLE;
  ASSERT NOT (SELECT alcohol_allowed FROM public.businesses WHERE id = biz), 'el dueño se autorizó solo';

  UPDATE public.businesses SET alcohol_allowed = true WHERE id = biz;
  INSERT INTO public.products (id, business_id, name, price, is_alcohol) VALUES (beer, biz, 'Cerveza', 30, true);

  -- La copia de un producto con alcohol también lo es.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  copy := public.duplicate_product(beer);
  RESET ROLE;
  ASSERT (SELECT is_alcohol FROM public.products WHERE id = copy), 'la copia perdió la marca';

  -- El cliente confirma su edad antes de pedir; el pedido queda marcado.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'pickup');
  ASSERT public.alcohol_confirmation_needed(ARRAY[beer]);
  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers)
    VALUES (ord, beer, 'Cerveza', 1, 30, '[]');
    ASSERT false, 'pidió alcohol sin confirmar su edad';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Para pedir alcohol%', SQLERRM;
  END;
  PERFORM public.confirm_adult();
  ASSERT NOT public.alcohol_confirmation_needed(ARRAY[beer]);
  INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers)
  VALUES (ord, beer, 'Cerveza', 1, 30, '[]');
  RESET ROLE;
  ASSERT (SELECT has_alcohol FROM public.orders WHERE id = ord), 'el pedido no quedó marcado';

  -- Retirado el permiso, ya no se vende.
  UPDATE public.businesses SET alcohol_allowed = false WHERE id = biz;
  SET LOCAL ROLE authenticated;
  -- Otro pedido: a uno que ya tiene artículos no se le agregan más.
  ord := gen_random_uuid();
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'pickup');
  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers, note)
    VALUES (ord, beer, 'Cerveza', 1, 30, '[]', 'otra');
    ASSERT false, 'se vendió sin permiso';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Este negocio ya no puede%', SQLERRM;
  END;
  RESET ROLE;
  RAISE NOTICE 'OK alcohol';
END $$;
ROLLBACK;
