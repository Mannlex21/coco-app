-- Máximo por pedido entre renglones, y no se borra la cuenta con efectivo o apartados pendientes.
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); drv uuid := gen_random_uuid();
  biz uuid := gen_random_uuid(); prod uuid; ord uuid := gen_random_uuid(); cash uuid := gen_random_uuid();
  summary jsonb;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli, drv]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']);
  INSERT INTO public.products (business_id, name, price, max_per_order) VALUES (biz, 'Tope', 10, 3) RETURNING id INTO prod;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'pickup');
  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers, note)
    VALUES (ord, prod, 'Tope', 2, 10, '[]', 'a'), (ord, prod, 'Tope', 2, 10, '[]', 'b');
    ASSERT false, 'dos renglones pasaron el máximo';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price_at_order, selected_modifiers, note)
  VALUES (ord, prod, 'Tope', 2, 10, '[]', 'a'), (ord, prod, 'Tope', 1, 10, '[]', 'b');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM public.orders WHERE id = ord;

  -- Entregado y cobrado por un independiente.
  INSERT INTO public.orders (id, business_id, client_id, driver_id, driver_type, delivery_address_text, delivery_location, subtotal, delivery_cost, driver_fee, platform_fee, total, status, payment_status, fulfillment, payment_method)
  VALUES (cash, biz, cli, drv, 'independent', 'x', '{"lat":0,"lng":0}', 300, 30, 30, 0, 330, 'delivered', 'paid', 'pickup', 'cash');
  UPDATE public.orders SET fulfillment = 'delivery', total = 330, driver_fee = 30 WHERE id = cash;
  -- Adeudo del repartidor con Coco.
  INSERT INTO public.driver_ledger (driver_id, kind, amount, note) VALUES (drv, 'adjustment', 50, 'prueba');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', drv)::text, true);
  summary := public.account_deletion_summary();
  ASSERT (summary->>'debt')::numeric >= 50, 'el aviso no cuenta el adeudo del repartidor';
  ASSERT (summary->>'cashToHand')::numeric > 0, 'el aviso no cuenta el efectivo';
  DELETE FROM public.driver_ledger WHERE driver_id = drv;
  -- «Ya lo entregué» sin confirmar sigue bloqueando.
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET cash_handed_at = now() WHERE id = cash;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', drv)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.delete_my_account();
    ASSERT false, 'se borró con efectivo sin confirmar';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Tienes efectivo%', SQLERRM;
  END;
  RESET ROLE;

  -- Si el dueño borra su cuenta, ese efectivo ya no atrapa al repartidor.
  ASSERT public.account_cash_to_hand(drv) > 0;
  UPDATE auth.users SET email = 'eliminado-' || own || '@eliminado.invalid' WHERE id = own;
  ASSERT public.account_cash_to_hand(drv) = 0, 'el repartidor queda atrapado';
  UPDATE auth.users SET email = own || '@t.test' WHERE id = own;

  -- Ya confirmado, el dueño debe un apartado de una cita.
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET status = 'cancelled', fulfillment = 'service', scheduled_for = now(), duration_minutes = 30,
    service_place = 'at_business', driver_id = NULL, driver_type = NULL, driver_fee = 0, cash_confirmed_at = now(),
    deposit_amount = 100, deposit_paid_at = now(), deposit_refund = 'pending' WHERE id = cash;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  ASSERT (public.account_deletion_summary()->>'refundsPending')::int = 1, 'el aviso no cuenta el apartado';
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.delete_my_account();
    ASSERT false, 'se borró debiendo un apartado';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'Tienes apartados%', SQLERRM;
  END;
  RESET ROLE;

  -- El repartidor, sin nada pendiente, sí puede.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', drv)::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.delete_my_account();
  RESET ROLE;

  -- El cliente elimina su cuenta: sus pedidos quedan sin nombre, teléfono ni dirección.
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET deposit_refund = NULL, client_name = 'Ana', client_phone = '3110000000',
    delivery_address_text = 'Casa 5', delivery_location = '{"lat":21.9,"lng":-105.3}' WHERE id = cash;
  -- Un mandado que sale de su casa: el origen y esa parada también son su dirección.
  INSERT INTO public.orders (id, client_id, kind, errand_type, errand_description, errand_payment, pickup_address, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, cli, 'errand', 'send', 'paquete', 'driver_advances', 'Casa 5', 'Tienda', '{"lat":21.9,"lng":-105.3}', 0, 40, 0, 40, 'cancelled', 'delivery');
  DELETE FROM public.errand_stops WHERE order_id = ord;
  INSERT INTO public.errand_stops (order_id, position, place, address, location)
  VALUES (ord, 1, 'client', 'Casa 5', '{"lat":21.9,"lng":-105.3}'), (ord, 2, 'place', 'Tienda', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.delete_my_account();
  RESET ROLE;
  ASSERT (SELECT client_name = 'Usuario eliminado' AND client_phone IS NULL
            AND delivery_address_text = 'Dirección eliminada' AND delivery_location = '{"lat":0,"lng":0}'::jsonb
            AND delivery_reference IS NULL AND delivered_location IS NULL AND route_snapshot IS NULL
          FROM public.orders WHERE id = cash), 'el pedido conserva datos de contacto';
  ASSERT (SELECT pickup_address = 'Dirección eliminada' AND client_phone IS NULL FROM public.orders WHERE id = ord), 'el mandado conserva el origen';
  ASSERT (SELECT array_agg(address ORDER BY position) = ARRAY['Dirección eliminada', 'Tienda'] FROM public.errand_stops WHERE order_id = ord), 'las paradas';
  ASSERT auth.uid() = cli, 'la sesión no se restauró';

  ASSERT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-cron-history'), 'falta limpiar la bitácora';
  RAISE NOTICE 'OK límites';
END $$;
ROLLBACK;
