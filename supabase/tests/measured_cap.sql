-- Sin máximo propio: por peso admite más de 99 pasos; por pieza no.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid(); b uuid := gen_random_uuid(); o uuid; kg uuid; pz uuid;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (own, own || '@t.test', '{"name":"Prueba"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, fulfillment_modes, "isOpen")
  VALUES (b, own, 'Carnes', 'Calle 1', '7830000000', 'active', now(), '{delivery,pickup}', true);
  INSERT INTO public.products (business_id, name, price, sale_unit, unit_step) VALUES (b, 'Bistec', 9, 'kg', 0.05) RETURNING id INTO kg;
  INSERT INTO public.products (business_id, name, price) VALUES (b, 'Hueso', 10) RETURNING id INTO pz;
  INSERT INTO public.orders (business_id, client_id, fulfillment, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status)
  VALUES (b, own, 'pickup', 'Calle 1', '{"lat":0,"lng":0}', 0, 0, 0, 0, 'pending') RETURNING id INTO o;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order) VALUES (o, kg, 200, 9);
  BEGIN
    INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order) VALUES (o, pz, 100, 10);
    ASSERT false, 'una pieza pasó de 99';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
END $$;
ROLLBACK;
