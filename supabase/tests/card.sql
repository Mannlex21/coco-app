-- Dinero con tarjeta: cobro, reparto, contracargo, cancelación y pago de cuotas. No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/card.sql
BEGIN;
DO $$
DECLARE
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  o uuid;
  o2 uuid;
  fee numeric;
  debt numeric;
BEGIN
  UPDATE public.platform_settings SET value = 1 WHERE key = 'pay_order_card';
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (b, 'b@prueba.local', '{"role":"business"}'), (c, 'c@prueba.local', '{}'), (d, 'd@prueba.local', '{"role":"driver"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen", accepts_card)
  VALUES (b, b, 'B', 'x', '7830000001', 'active', now(), true, true);
  ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
  ALTER TABLE public.orders DISABLE TRIGGER orders_require_items;
  ALTER TABLE public.orders DISABLE TRIGGER orders_price;

  INSERT INTO public.orders (business_id, client_id, kind, fulfillment, status, delivery_address_text, delivery_location,
    subtotal, delivery_cost, driver_fee, platform_fee, total, payment_method)
  VALUES (b, c, 'business', 'delivery', 'pending', 'x', '{"lat":20.9,"lng":-97.4}', 100, 40, 40, 0, 140, 'card')
  RETURNING id INTO o;

  ASSERT public.order_card_paid(o, 'p1', 140, 5) = 'paid', 'no se anotó el cobro';
  ASSERT public.order_card_paid(o, 'p1', 140, 5) = 'known', 'el mismo cobro entró dos veces';
  ASSERT public.order_card_paid(o, 'p2', 140, 5) = 'refunding', 'un segundo cobro debe devolverse';
  ASSERT (SELECT status FROM public.order_payments WHERE mp_payment_id = 'p2') = 'refund_pending', 'p2 sin devolver';

  -- Entrega con repartidor independiente: el envío es suyo y la venta, menos comisión de MP, del negocio.
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET status = 'assigned', driver_id = d, driver_type = 'independent' WHERE id = o;
  UPDATE public.orders SET status = 'in_transit' WHERE id = o;
  UPDATE public.orders SET status = 'delivered' WHERE id = o;
  SELECT platform_fee INTO fee FROM public.orders WHERE id = o;
  ASSERT (SELECT sum(amount) FROM public.driver_ledger WHERE order_id = o AND kind = 'card_sale') = -40, 'parte del repartidor';
  ASSERT (SELECT sum(amount) FROM public.business_ledger WHERE order_id = o AND kind = 'card_sale') = -95, 'parte del negocio';
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = fee - 95, 'saldo tras entregar';

  -- Contracargo perdido con entrega comprobada: lo paga el negocio, una sola vez.
  UPDATE public.orders SET pin_required = false, delivered_location = delivery_location, needs_review = false WHERE id = o;
  ASSERT public.card_chargeback('p1', 'settled') = 'business', 'responsable del contracargo';
  ASSERT public.card_chargeback('p1', 'settled') = 'business', 'aviso repetido';
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = fee, 'saldo tras el contracargo';
  ASSERT (SELECT status FROM public.order_payments WHERE mp_payment_id = 'p1') = 'refunded', 'pago sin marcar';
  ASSERT public.card_chargeback('no-existe', 'settled') = 'unknown', 'pago desconocido';

  -- Cancelar un pedido ya cobrado lo manda a devolución.
  INSERT INTO public.orders (business_id, client_id, kind, fulfillment, status, delivery_address_text, delivery_location,
    subtotal, delivery_cost, driver_fee, platform_fee, total, payment_method)
  VALUES (b, c, 'business', 'delivery', 'pending', 'x', '{"lat":20.9,"lng":-97.4}', 100, 40, 40, 0, 140, 'card')
  RETURNING id INTO o2;
  PERFORM public.order_card_paid(o2, 'p3', 140, 5);
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'business', cancellation_reason = 'prueba' WHERE id = o2;
  ASSERT (SELECT status FROM public.order_payments WHERE mp_payment_id = 'p3') = 'refund_pending', 'cancelado sin devolver';

  -- Pago de cuotas por Mercado Pago: el aviso repetido no abona dos veces, y la devolución regresa el adeudo.
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = b;
  ASSERT public.billing_gateway_payment('g1', b, NULL, 50), 'no abonó';
  ASSERT NOT public.billing_gateway_payment('g1', b, NULL, 50), 'abonó dos veces';
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = debt - 50, 'saldo tras pagar';
  ASSERT public.billing_gateway_payment('g1', b, NULL, 50, true), 'no revirtió';
  ASSERT NOT public.billing_gateway_payment('g1', b, NULL, 50, true), 'revirtió dos veces';
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = debt, 'saldo tras la devolución';
  RAISE NOTICE 'OK tarjeta';
END $$;
ROLLBACK;
