-- Comanda de cocina: vincular una pantalla sin cuenta, ver y marcar solo lo suyo. No deja datos.
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER orders_scope_check;
ALTER TABLE public.orders DISABLE TRIGGER orders_require_items;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); biz uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  prod uuid := gen_random_uuid(); pick uuid := gen_random_uuid(); ship uuid := gen_random_uuid(); alien uuid := gen_random_uuid();
  screen jsonb; feed jsonb; item uuid; token text; n int;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli]) x;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'A', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']),
         (other, cli, 'B', 'Calle 2', '7830000001', 'active', true, ARRAY['delivery']);
  INSERT INTO public.products (id, business_id, name, price) VALUES (prod, biz, 'Torta', 30);
  INSERT INTO public.orders (id, business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total, status, fulfillment)
  VALUES (pick, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'pickup'),
         (ship, biz, cli, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'delivery'),
         (alien, other, own, 'x', '{"lat":0,"lng":0}', 30, 0, 0, 30, 'pending', 'delivery');
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order) VALUES (pick, prod, 2, 30), (ship, prod, 1, 30);
  UPDATE public.orders SET status = 'accepted' WHERE id IN (pick, ship, alien);
  SELECT id INTO item FROM public.order_items WHERE order_id = pick;
  UPDATE public.platform_settings SET value = 1 WHERE key = 'kitchen_enabled';

  -- La pantalla pide su código sin sesión y no ve nada hasta que la vinculan.
  SET LOCAL ROLE anon;
  screen := public.kitchen_screen_new();
  token := screen ->> 'token';
  ASSERT public.kitchen_feed(token) ->> 'state' = 'waiting', 'sin vincular';
  ASSERT public.kitchen_feed('otra') ->> 'state' = 'expired', 'llave inventada';
  BEGIN
    PERFORM public.kitchen_item_set(token, pick, NULL, 'prep');
    ASSERT false, 'marcó sin vincular';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.kitchen_screens;
    ASSERT false, 'anon leyó las pantallas';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- Otro usuario no la vincula a un negocio ajeno.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.kitchen_screen_link(screen ->> 'code', biz, 'x');
    ASSERT false, 'vinculó sin ser el dueño';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  ASSERT NOT public.kitchen_screen_link('000000', biz, 'x'), 'aceptó un código malo';
  ASSERT public.kitchen_screen_link(lower(screen ->> 'code'), biz, '  '), 'no vinculó';
  ASSERT NOT public.kitchen_screen_link(screen ->> 'code', biz, 'x'), 'el código sirvió dos veces';
  ASSERT (SELECT name FROM public.kitchen_screens WHERE business_id = biz) = 'Cocina', 'nombre por defecto';
  -- Tiempos de espera: los cambia el dueño, el rojo siempre después del ámbar.
  ASSERT (public.kitchen_feed(token) ->> 'warn_min') = '10' AND (public.kitchen_feed(token) ->> 'late_min') = '20', 'tiempos por defecto';
  INSERT INTO public.kitchen_settings (business_id, warn_min, late_min) VALUES (biz, 5, 12);
  ASSERT (public.kitchen_feed(token) ->> 'warn_min') = '5' AND (public.kitchen_feed(token) ->> 'late_min') = '12', 'no tomó los tiempos';
  BEGIN
    UPDATE public.kitchen_settings SET warn_min = 12 WHERE business_id = biz;
    ASSERT false, 'aceptó ámbar igual a rojo';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Otra cuenta no los ve ni los cambia.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  ASSERT NOT EXISTS (SELECT 1 FROM public.kitchen_settings WHERE business_id = biz), 'otro ve los tiempos';
  UPDATE public.kitchen_settings SET warn_min = 1 WHERE business_id = biz;
  ASSERT (public.kitchen_feed(token) ->> 'warn_min') = '5', 'otro cambió los tiempos';
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE anon;
  feed := public.kitchen_feed(token);
  ASSERT feed ->> 'state' = 'ok' AND jsonb_array_length(feed -> 'orders') = 2, 'no ve sus dos pedidos: ' || feed::text;
  ASSERT feed::text NOT LIKE '%delivery_address%' AND feed::text NOT LIKE '%total%', 'filtra datos';
  -- No toca pedidos de otro negocio ni artículos de otro pedido.
  BEGIN
    PERFORM public.kitchen_order_done(token, alien, true);
    ASSERT false, 'marcó un pedido ajeno';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.kitchen_item_set(token, ship, item, 'prep');
    ASSERT false, 'marcó un artículo de otro pedido';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM public.kitchen_item_set(token, pick, item, 'prep');
  ASSERT public.kitchen_feed(token) -> 'orders' @> jsonb_build_array(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('state', 'prep')))), 'no quedó preparando';
  PERFORM public.kitchen_item_set(token, pick, NULL, '');

  -- Para recoger: «Lista» avisa al cliente una sola vez y ya no se regresa.
  PERFORM public.kitchen_order_done(token, pick, true);
  PERFORM public.kitchen_order_done(token, pick, true);
  BEGIN
    PERFORM public.kitchen_order_done(token, pick, false);
    ASSERT false, 'regresó un pedido ya avisado';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  -- A domicilio: «Lista» no cambia el pedido y se puede regresar.
  PERFORM public.kitchen_order_done(token, ship, true);
  PERFORM public.kitchen_order_done(token, ship, false);
  PERFORM public.kitchen_order_done(token, ship, true);
  RESET ROLE;
  ASSERT (SELECT status FROM public.orders WHERE id = pick) = 'ready', 'recoger no quedó listo';
  ASSERT (SELECT status FROM public.orders WHERE id = ship) = 'accepted', 'domicilio cambió de estado';
  ASSERT (SELECT count(*) FROM public.user_notifications WHERE user_id = cli AND title = 'Tu pedido está listo') = 1, 'aviso al cliente';
  ASSERT (SELECT count(*) FROM public.user_notifications WHERE user_id = own AND type = 'kitchen_ready' AND app = 'business') = 2, 'avisos al negocio';

  -- Cancelado: aparece activo hasta que cocina lo quita.
  PERFORM public.kitchen_feed(token);
  DELETE FROM public.kitchen_orders WHERE order_id = ship;
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'business', cancellation_reason = 'x', updated_at = now() WHERE id = ship;
  ASSERT public.kitchen_feed(token) -> 'orders' @> jsonb_build_array(jsonb_build_object('id', ship, 'cancelled', true, 'done', false)), 'cancelado no sale';
  PERFORM public.kitchen_order_done(token, ship, true);
  ASSERT NOT public.kitchen_feed(token) -> 'orders' @> jsonb_build_array(jsonb_build_object('id', ship)), 'cancelado no se quitó';

  -- Máximo 3 pantallas: la cuarta no entra, y al desvincular una vuelve a haber lugar.
  FOR n IN 2..4 LOOP
    PERFORM set_config('request.jwt.claims', '', true);
    screen := public.kitchen_screen_new();
    PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
    IF n < 4 THEN
      ASSERT public.kitchen_screen_link(screen ->> 'code', biz, 'Pantalla ' || n), 'no vinculó la ' || n;
    ELSE
      BEGIN
        PERFORM public.kitchen_screen_link(screen ->> 'code', biz, 'De más');
        ASSERT false, 'vinculó una cuarta pantalla';
      EXCEPTION WHEN raise_exception THEN NULL;
      END;
      DELETE FROM public.kitchen_screens WHERE business_id = biz AND name = 'Pantalla 2';
      ASSERT public.kitchen_screen_link(screen ->> 'code', biz, 'Cuarta'), 'no liberó el lugar';
    END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);

  -- Apagada en la plataforma, y desvinculada por el dueño.
  UPDATE public.platform_settings SET value = 0 WHERE key = 'kitchen_enabled';
  ASSERT public.kitchen_feed(token) ->> 'state' = 'off', 'siguió encendida';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.kitchen_screens WHERE business_id = biz;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  ASSERT public.kitchen_feed(token) ->> 'state' = 'expired', 'siguió vinculada';
  RAISE NOTICE 'OK cocina';
END $$;
ROLLBACK;
