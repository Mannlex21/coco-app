-- Reglas que cierran o cancelan pedidos: cierre automático, cancelación del cliente, PIN de entrega y
-- efectivo. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/cancel_rules.sql
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
-- Un pedido a domicilio ya aceptado hace p_hours horas.
CREATE FUNCTION pg_temp.accepted(biz uuid, cli uuid, p_hours numeric) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE o uuid;
BEGIN
  INSERT INTO public.orders (business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status)
  VALUES (biz, cli, 'delivery', 'Calle 1', '{"lat":0,"lng":0}', 100, 0, 0, 100, 'pending') RETURNING id INTO o;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, product_name)
  SELECT o, p.id, 1, 100, p.name FROM public.products p WHERE p.business_id = biz LIMIT 1;
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET accepted_at = now() - p_hours * interval '1 hour' WHERE id = o;
  RETURN o;
END $f$;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); drv uuid := gen_random_uuid();
  biz uuid := gen_random_uuid();
  ignored uuid; offered uuid; sent uuid; fresh uuid; late uuid; road uuid;
  code text; i int; r record;
BEGIN
  UPDATE public.platform_settings SET value = CASE key WHEN 'order_auto_close_hours' THEN 24 ELSE 90 END
  WHERE key IN ('order_auto_close_hours', 'order_cancel_after_minutes');
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli, drv]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', now(), true, ARRAY['pickup','delivery']);
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'P', 100);

  -- Cierre automático.
  ignored := pg_temp.accepted(biz, cli, 25);
  offered := pg_temp.accepted(biz, cli, 25);
  INSERT INTO public.order_offers (order_id, driver_id) VALUES (offered, drv);
  sent := pg_temp.accepted(biz, cli, 25);
  UPDATE public.orders SET driver_id = drv, driver_type = 'independent', status = 'assigned' WHERE id = sent;
  fresh := pg_temp.accepted(biz, cli, 1);
  PERFORM public.close_stale_orders();
  SELECT status, cancelled_by INTO r FROM public.orders WHERE id = ignored;
  ASSERT r.status = 'cancelled' AND r.cancelled_by = 'business', 'sin ofrecerlo: es cancelación del negocio';
  SELECT status, cancelled_by INTO r FROM public.orders WHERE id = offered;
  ASSERT r.status = 'cancelled' AND r.cancelled_by = 'system', 'ofrecido y sin repartidor: nadie tiene la falta';
  SELECT status, auto_closed_at INTO r FROM public.orders WHERE id = sent;
  ASSERT r.status = 'delivered' AND r.auto_closed_at IS NOT NULL, 'con repartidor se da por entregado';
  ASSERT (SELECT status FROM public.orders WHERE id = fresh) = 'accepted', 'uno reciente no se toca';

  -- Cancelación del cliente.
  late := pg_temp.accepted(biz, cli, 2);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  BEGIN
    PERFORM public.client_cancel_order(fresh, NULL, 'overdue');
    ASSERT false, 'canceló por atraso antes de tiempo';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  ASSERT public.client_cancel_order(fresh, NULL, 'mutual') = 'requested', 'de común acuerdo: lo confirma el negocio';
  ASSERT public.client_cancel_order(late, NULL, 'overdue') = 'cancelled';
  ASSERT (SELECT cancelled_by FROM public.orders WHERE id = late) = 'client';
  PERFORM set_config('request.jwt.claims', '', true);

  -- PIN: cinco fallos bloquean; con el correcto se entrega.
  road := pg_temp.accepted(biz, cli, 1);
  UPDATE public.orders SET driver_id = drv, driver_type = 'independent', status = 'assigned' WHERE id = road;
  UPDATE public.orders SET status = 'in_transit' WHERE id = road;
  SELECT pin INTO code FROM public.order_pins WHERE order_id = road;
  ASSERT code IS NOT NULL, 'el pedido no tiene PIN';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', drv)::text, true);
  FOR i IN 1..5 LOOP
    ASSERT NOT public.confirm_delivery(road, 'x'), 'aceptó un PIN malo';
  END LOOP;
  BEGIN
    PERFORM public.confirm_delivery(road, code);
    ASSERT false, 'no se bloqueó tras cinco fallos';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.order_pins SET locked_until = NULL WHERE order_id = road;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', drv)::text, true);
  ASSERT public.confirm_delivery(road, code);
  ASSERT (SELECT status FROM public.orders WHERE id = road) = 'delivered';

  -- Efectivo: solo lo confirma quien tiene permiso en el negocio.
  BEGIN
    PERFORM public.business_confirm_cash(ARRAY[road]);
    ASSERT false, 'el repartidor confirmó su propio efectivo';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET payment_method = 'cash', payment_status = 'paid', total = 130, driver_fee = 30 WHERE id = road;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  ASSERT public.business_confirm_cash(ARRAY[road]) = 1, 'el dueño no pudo confirmar';
  ASSERT (SELECT cash_confirmed_at IS NOT NULL FROM public.orders WHERE id = road);
END $$;
ROLLBACK;
