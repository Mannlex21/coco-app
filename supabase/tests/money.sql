-- Comisión por pedido, gratis del mes, tope, cancelaciones y saldo. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/money.sql
BEGIN;
-- Sin sesión (auth.uid() nulo) las guardas dejan pasar; los cobros corren igual.
CREATE FUNCTION pg_temp.place(biz uuid, client uuid, amount numeric) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE o uuid;
BEGIN
  INSERT INTO public.orders (business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status)
  VALUES (biz, client, 'pickup', 'Calle 1', '{"lat":0,"lng":0}', amount, 0, 0, amount, 'pending') RETURNING id INTO o;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, product_name)
  SELECT o, p.id, 1, amount, p.name FROM public.products p WHERE p.business_id = biz LIMIT 1;
  RETURN o;
END $f$;
CREATE FUNCTION pg_temp.deliver(biz uuid, client uuid, amount numeric) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE o uuid := pg_temp.place(biz, client, amount);
BEGIN
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET status = 'delivered' WHERE id = o;
END $f$;
CREATE FUNCTION pg_temp.cancel(biz uuid, client uuid, amount numeric) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE o uuid := pg_temp.place(biz, client, amount);
BEGIN
  UPDATE public.orders SET status = 'accepted' WHERE id = o;
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'business' WHERE id = o;
END $f$;
DO $$
DECLARE
  owner_id uuid := gen_random_uuid();
  client_id uuid := gen_random_uuid();
  biz uuid;
  free_orders int;
  free_cancels int;
  i int;
  debt numeric;
BEGIN
  -- Las reglas se fijan aquí: la prueba revisa el cálculo, no los valores configurados.
  UPDATE public.platform_settings SET value = CASE key
    WHEN 'fee_order_fixed' THEN 0 WHEN 'fee_order_percent' THEN 4 WHEN 'fee_order_max' THEN 15
    WHEN 'fee_free_orders' THEN 2 WHEN 'free_cancels_month' THEN 1 WHEN 'launch_free_months' THEN 0 ELSE value END;
  free_orders := 2;
  free_cancels := 1;

  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (owner_id, 'dueno@prueba.local', '{"role":"business","name":"Dueño"}'),
    (client_id, 'cliente@prueba.local', '{"role":"client","name":"Cliente"}');
  INSERT INTO public.businesses ("ownerId", name, address, phone, status, approved_at, "createdAt", fulfillment_modes, "isOpen")
  VALUES (owner_id, 'Prueba', 'Calle 1', '7830000000', 'active', now() - interval '1 year', now() - interval '1 year', ARRAY['pickup', 'delivery'], true)
  RETURNING id INTO biz;
  INSERT INTO public.products (business_id, name, price) VALUES (biz, 'Producto', 100);
  ASSERT NOT EXISTS (SELECT 1 FROM public.fee_offers(biz, NULL) WHERE percent > 0), 'hay una promoción activa que altera la prueba';

  -- Pedidos entregados: los gratis del mes, 4 % y el tope.
  FOR i IN 1..4 LOOP
    PERFORM pg_temp.deliver(biz, client_id, (ARRAY[200, 200, 200, 1000])[i]);
  END LOOP;
  ASSERT (SELECT count(*) FROM public.business_ledger WHERE business_id = biz AND kind = 'platform_fee' AND amount = 0) = free_orders,
    'los pedidos gratis del mes deben verse en los movimientos en $0';
  ASSERT (SELECT coalesce(sum(o.platform_fee), 0) FROM public.orders o WHERE o.business_id = biz) = 23, 'comisiones: esperaba 8 + 15';
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = biz;
  ASSERT debt = 23, format('saldo tras entregar: %s, esperaba 23', debt);

  -- Cancelar un pedido aceptado: los primeros son gratis, luego se cobra la cuota.
  FOR i IN 1..free_cancels + 1 LOOP
    PERFORM pg_temp.cancel(biz, client_id, 200);
  END LOOP;
  SELECT "weeklyDebt" INTO debt FROM public.businesses WHERE id = biz;
  ASSERT debt = 31, format('saldo tras cancelar: %s, esperaba 31', debt);
  ASSERT (SELECT sum(amount) FROM public.business_ledger WHERE business_id = biz) = debt, 'los movimientos no suman el saldo';
  RAISE NOTICE 'OK dinero';
END $$;
ROLLBACK;
