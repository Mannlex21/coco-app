-- Empleados con código y mesas: permisos, mesero responsable, cocina, QR del cliente y cobro. No deja datos.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid(); ana uuid := gen_random_uuid(); beto uuid := gen_random_uuid(); caja uuid := gen_random_uuid();
  nadie uuid := gen_random_uuid(); nueva uuid := gen_random_uuid(); biz uuid := gen_random_uuid();
  torta uuid := gen_random_uuid(); agua uuid := gen_random_uuid(); grp uuid := gen_random_uuid(); opt uuid := gen_random_uuid();
  big uuid; acc uuid; acc2 uuid; req uuid := gen_random_uuid(); r jsonb; t jsonb; screen jsonb; token text; tcode text; item uuid; n numeric;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x.id, x.id || '@t.test', jsonb_build_object('name', x.name, 'role', 'business')
  FROM (VALUES (own, 'Dueña'), (ana, 'Ana'), (beto, 'Beto'), (caja, 'Caja'), (nadie, 'Nadie')) x(id, name);
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes)
  VALUES (biz, own, 'Fonda', 'Calle 1', '7830000000', 'active', true, ARRAY['pickup','delivery']);
  INSERT INTO public.products (id, business_id, name, price, stock) VALUES (torta, biz, 'Torta', 30, 10);
  INSERT INTO public.products (id, business_id, name, price) VALUES (agua, biz, 'Agua', 20);
  INSERT INTO public.product_variants (product_id, value1, price, stock) VALUES (agua, 'Grande', 25, 5) RETURNING id INTO big;
  INSERT INTO public.modifier_groups (id, business_id, name, min_selectable, max_selectable) VALUES (grp, biz, 'Sabor', 1, 1);
  INSERT INTO public.modifier_options (id, business_id, name, extra_price) VALUES (opt, biz, 'Jamaica', 3);
  INSERT INTO public.modifier_group_options (group_id, option_id) VALUES (grp, opt);
  INSERT INTO public.product_modifiers (product_id, modifier_group_id) VALUES (agua, grp);
  INSERT INTO public.business_staff (business_id, user_id, status, permissions, accepted_at) VALUES
    (biz, ana, 'active', '{"tables_serve": true}', now()), (biz, beto, 'active', '{"tables_serve": true}', now()),
    (biz, caja, 'active', '{"tables_serve": true, "tables_charge": true}', now()),
    (biz, nadie, 'active', '{"catalog_view": true}', now());
  UPDATE public.platform_settings SET value = 1 WHERE key = 'kitchen_enabled';
  INSERT INTO public.kitchen_settings (business_id, table_count) VALUES (biz, 5);

  -- ---------- Alta con código ----------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ana)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.staff_invite_create(biz, 'Lupe', '{}');
    ASSERT false, 'un mesero dio de alta';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.staff_invite_claim('AAAAAA', 'x');
    ASSERT false, 'un usuario canjeó sin la llave de servicio';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.staff_invite_create(biz, 'Lupe', '{"inventado": true}');
    ASSERT false, 'aceptó un permiso inventado';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  tcode := public.staff_invite_create(biz, ' Lupe ', '{"tables_charge": true}') ->> 'code';
  ASSERT EXISTS (SELECT 1 FROM public.staff_invites i WHERE i.code = tcode), 'el dueño no ve su invitación';
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  ASSERT public.staff_invite_claim('ZZZZZZ', '1.1.1.1') IS NULL, 'canjeó un código malo';
  ASSERT public.staff_invite_claim(lower(tcode), '1.1.1.1') ->> 'name' = 'Lupe', 'no canjeó';
  ASSERT public.staff_invite_claim(tcode, '1.1.1.1') IS NULL, 'el código sirvió dos veces';
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (nueva, 'emp-x@empleado.coco.invalid', '{"name":"x","role":"business"}');
  PERFORM public.staff_invite_finish(tcode, nueva, 'Teléfono');
  ASSERT (SELECT email IS NULL AND name = 'Lupe' FROM public.users WHERE id = nueva), 'datos de la cuenta sin correo';
  ASSERT (SELECT status = 'active' AND permissions = '{"tables_charge": true, "tables_serve": true}'
          FROM public.business_staff WHERE user_id = nueva), 'no quedó ligada con sus permisos';
  ASSERT NOT EXISTS (SELECT 1 FROM public.staff_invites i WHERE i.code = tcode), 'la invitación sigue';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  DELETE FROM public.business_staff WHERE user_id = nueva;
  RESET ROLE;
  ASSERT (SELECT banned_until > now() + interval '50 years' FROM auth.users WHERE id = nueva), 'la cuenta sin correo siguió viva';
  ASSERT NOT EXISTS (SELECT 1 FROM public.staff_devices WHERE user_id = nueva), 'quedó el dispositivo';

  -- Con muchos intentos fallidos se frena.
  PERFORM set_config('request.jwt.claims', '', true);
  FOR i IN 1..8 LOOP PERFORM public.staff_invite_claim('ZZZZZZ', '2.2.2.2'); END LOOP;
  BEGIN
    PERFORM public.staff_invite_claim('ZZZZZZ', '2.2.2.2');
    ASSERT false, 'no frenó los intentos';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- ---------- Abrir y mandar a cocina ----------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', nadie)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.tables_floor(biz);
    ASSERT false, 'sin permiso vio las mesas';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.table_accounts;
    ASSERT false, 'leyó la tabla directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', ana)::text, true);
  SET LOCAL ROLE authenticated;
  ASSERT (public.tables_floor(biz) ->> 'count')::int = 5, 'número de mesas';
  ASSERT jsonb_array_length(public.tables_floor(biz) -> 'waiters') = 4, 'meseros';
  BEGIN
    PERFORM public.table_open(biz, 6, 2);
    ASSERT false, 'abrió una mesa que no existe';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  acc := public.table_open(biz, 1, 2);
  BEGIN
    PERFORM public.table_open(biz, 1, 2);
    ASSERT false, 'abrió dos veces la mesa';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.table_send(acc, jsonb_build_array(jsonb_build_object('product_id', agua, 'variant_id', big, 'quantity', 1)), gen_random_uuid());
    ASSERT false, 'sin la opción obligatoria';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  r := jsonb_build_array(
    jsonb_build_object('product_id', torta, 'quantity', 2, 'note', 'sin chile'),
    jsonb_build_object('product_id', agua, 'variant_id', big, 'quantity', 1, 'modifiers', jsonb_build_array(jsonb_build_object('name', 'Jamaica'))));
  PERFORM public.table_send(acc, r, req);
  PERFORM public.table_send(acc, r, req);  -- reintento
  t := public.table_account(acc);
  ASSERT jsonb_array_length(t -> 'items') = 2 AND (t ->> 'total')::numeric = 88, 'precios: ' || (t ->> 'total');
  ASSERT t ->> 'waiter_name' = 'Ana', 'responsable';
  RESET ROLE;
  ASSERT (SELECT stock FROM public.products WHERE id = torta) = 8, 'no apartó existencias';
  ASSERT (SELECT stock FROM public.product_variants WHERE id = big) = 4, 'no apartó la variante';

  -- Otro mesero ve la mesa pero no la modifica ni la cobra.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', beto)::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.table_account(acc);
  BEGIN
    PERFORM public.table_send(acc, r, gen_random_uuid());
    ASSERT false, 'otro mesero agregó';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.table_charge(acc, 'terminal', 88);
    ASSERT false, 'cobró sin permiso';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;

  -- ---------- Cocina ----------
  PERFORM set_config('request.jwt.claims', '', true);
  screen := public.kitchen_screen_new(); token := screen ->> 'token';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  ASSERT public.kitchen_screen_link(screen ->> 'code', biz, 'Cocina'), 'no vinculó';
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE anon;
  t := public.kitchen_feed(token) -> 'orders' -> 0;
  ASSERT t ->> 'fulfillment' = 'table' AND (t ->> 'table')::int = 1 AND t ->> 'waiter' = 'Ana', 'comanda de mesa';
  ASSERT jsonb_array_length(t -> 'items') = 2 AND NOT (t -> 'items' -> 0 ->> 'new')::boolean, 'platillos';
  item := (t -> 'items' -> 0 ->> 'id')::uuid;
  PERFORM public.kitchen_item_set(token, acc, item, 'prep');
  ASSERT public.kitchen_feed(token) -> 'orders' -> 0 -> 'items' @> jsonb_build_array(jsonb_build_object('id', item, 'state', 'prep')), 'preparando';
  PERFORM public.kitchen_order_done(token, acc, true, ARRAY(SELECT (x ->> 'id')::uuid FROM jsonb_array_elements(t -> 'items') x));
  t := public.kitchen_feed(token) -> 'orders' -> 0;
  ASSERT (t ->> 'done')::boolean AND (t ->> 'can_return')::boolean, 'no pasó a completadas';
  PERFORM public.kitchen_order_done(token, acc, false);
  ASSERT NOT (public.kitchen_feed(token) -> 'orders' -> 0 ->> 'done')::boolean, 'no regresó';
  PERFORM public.kitchen_order_done(token, acc, true);
  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.user_notifications WHERE user_id = ana AND type = 'table_ready'), 'sin aviso a Ana';
  ASSERT NOT EXISTS (SELECT 1 FROM public.user_notifications WHERE user_id = beto AND type = 'table_ready'), 'avisó a Beto';

  -- Algo más a la misma mesa: llega como NUEVO, sin lo anterior.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ana)::text, true);
  SET LOCAL ROLE authenticated;
  ASSERT (public.tables_floor(biz) -> 'accounts' -> 0 ->> 'ready')::int = 2, 'comanda lista en el salón';
  PERFORM public.table_serve(acc);
  RESET ROLE;
  UPDATE public.table_items SET sent_at = sent_at - interval '10 minutes', ready_at = ready_at - interval '9 minutes' WHERE account_id = acc;
  SET LOCAL ROLE authenticated;
  PERFORM public.table_send(acc, jsonb_build_array(jsonb_build_object('product_id', torta, 'quantity', 1)), gen_random_uuid());
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  t := public.kitchen_feed(token) -> 'orders' -> 0;
  ASSERT jsonb_array_length(t -> 'items') = 1 AND (t -> 'items' -> 0 ->> 'new')::boolean, 'lo nuevo';
  item := (t -> 'items' -> 0 ->> 'id')::uuid;

  -- Quitar lo enviado pide permiso de cobro y cocina lo ve tachado.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ana)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.table_item_remove(item);
    ASSERT false, 'quitó sin permiso de cobro';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM public.table_pass(acc, beto);
  BEGIN
    PERFORM public.table_serve(acc);
    ASSERT false, 'siguió modificando tras pasar la mesa';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', caja)::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.table_item_remove(item);
  RESET ROLE;
  ASSERT (SELECT stock FROM public.products WHERE id = torta) = 8, 'no devolvió la pieza';
  PERFORM set_config('request.jwt.claims', '', true);
  t := public.kitchen_feed(token) -> 'orders' -> 0;
  ASSERT (t ->> 'cancelled')::boolean AND (t -> 'items' -> 0 ->> 'removed')::boolean, 'cocina no se enteró';
  PERFORM public.kitchen_order_done(token, acc, true, ARRAY[item]);
  ASSERT (public.kitchen_feed(token) -> 'orders' -> 0 ->> 'done')::boolean, 'no se quitó la tarjeta';

  -- ---------- QR de la mesa ----------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  t := public.table_codes_list(biz);
  ASSERT jsonb_array_length(t) = 5, 'un código por mesa';
  tcode := t -> 1 ->> 'code';
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE anon;
  ASSERT public.table_public('NOEXISTE') IS NULL, 'código inventado';
  ASSERT (public.table_public(tcode) ->> 'number')::int = 2, 'mesa del código';
  req := gen_random_uuid();
  r := jsonb_build_array(jsonb_build_object('product_id', torta, 'quantity', 1));
  PERFORM public.table_public_order(tcode, r, req);
  PERFORM public.table_public_order(tcode, r, req);
  t := public.table_public(tcode);
  ASSERT jsonb_array_length(t -> 'items') = 1 AND t -> 'items' -> 0 ->> 'state' = 'client' AND (t ->> 'total')::numeric = 0, 'pedido del cliente';
  PERFORM public.table_public_bill(tcode);
  ASSERT (public.table_public(tcode) ->> 'bill_requested')::boolean, 'pidió la cuenta';
  ASSERT jsonb_array_length(public.kitchen_feed(token) -> 'orders') = 1, 'fue a cocina sin confirmar';
  FOR i IN 1..4 LOOP PERFORM public.table_public_order(tcode, r, gen_random_uuid()); END LOOP;
  BEGIN
    PERFORM public.table_public_order(tcode, r, gen_random_uuid());
    ASSERT false, 'sin límite de envíos';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;
  ASSERT (SELECT stock FROM public.products WHERE id = torta) = 8, 'el cliente apartó existencias';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', beto)::text, true);
  SET LOCAL ROLE authenticated;
  SELECT (x ->> 'id')::uuid INTO acc2 FROM jsonb_array_elements(public.tables_floor(biz) -> 'accounts') x WHERE (x ->> 'number')::int = 2;
  PERFORM public.table_confirm(acc2);
  ASSERT public.table_account(acc2) ->> 'waiter_name' = 'Beto', 'quien confirma queda responsable';
  RESET ROLE;
  ASSERT (SELECT stock FROM public.products WHERE id = torta) = 3, 'confirmar no apartó';

  -- ---------- Cobrar ----------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', caja)::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.table_charge(acc, 'cash', 1, 100);
    ASSERT false, 'cobró con total viejo';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.table_charge(acc, 'cash', 88, 50);
    ASSERT false, 'efectivo de menos';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  n := public.table_charge(acc, 'cash', 88, 100);
  ASSERT n = 12, 'cambio';
  BEGIN
    PERFORM public.table_charge(acc, 'cash', 88, 100);
    ASSERT false, 'cobró dos veces';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  -- Cerrar sin cobrar devuelve las existencias.
  PERFORM public.table_cancel(acc2);
  ASSERT jsonb_array_length(public.tables_floor(biz) -> 'accounts') = 0, 'mesas libres';
  RESET ROLE;
  ASSERT (SELECT stock FROM public.products WHERE id = torta) = 8, 'cancelar no devolvió';
  ASSERT (SELECT count(*) FROM public.orders WHERE business_id = biz) = 0, 'las mesas no crean pedidos';
  RAISE NOTICE 'OK mesas';
END $$;
ROLLBACK;
