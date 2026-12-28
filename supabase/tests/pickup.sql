-- Recoger en el negocio: aceptado -> listo (aviso al cliente) -> entregado. No deja datos.
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
ALTER TABLE public.orders DISABLE TRIGGER orders_require_items;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); biz uuid := gen_random_uuid();
  ord uuid := gen_random_uuid(); ship uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']);
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (ord, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'pickup'),
         (ship, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'delivery');
  UPDATE public.orders SET status = 'accepted' WHERE id IN (ord, ship);

  -- Un envío a domicilio nunca queda «listo para recoger».
  BEGIN
    UPDATE public.orders SET status = 'ready' WHERE id = ship;
    ASSERT false, 'un envío quedó listo';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- El cliente no lo marca.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.orders SET status = 'ready' WHERE id = ord;
  RESET ROLE;
  ASSERT (SELECT status FROM public.orders WHERE id = ord) = 'accepted', 'el cliente marcó listo';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.orders SET status = 'ready' WHERE id = ord;
  ASSERT (public.account_deletion_summary())::text IS NOT NULL;
  UPDATE public.orders SET status = 'delivered' WHERE id = ord;
  RESET ROLE;
  ASSERT (SELECT status = 'delivered' AND payment_status = 'paid' AND delivered_at IS NOT NULL FROM public.orders WHERE id = ord),
    'no quedó entregado y cobrado';
  ASSERT (SELECT count(*) FROM public.user_notifications WHERE user_id = cli AND title = 'Tu pedido está listo') = 1, 'un solo aviso';

  -- Un pedido listo lo puede cancelar el negocio, con motivo.
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = ord;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.orders SET status = 'ready' WHERE id = ord;
  UPDATE public.orders SET status = 'cancelled', cancellation_reason = 'No llegó' WHERE id = ord;
  RESET ROLE;
  ASSERT (SELECT status = 'cancelled' AND cancelled_by = 'business' FROM public.orders WHERE id = ord), 'no se canceló';
  RAISE NOTICE 'OK recoger';
END $$;
ROLLBACK;
