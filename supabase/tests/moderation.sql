-- Moderación (20600): palabras prohibidas, candado de ocultar, reportes y eliminar. No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/moderation.sql
BEGIN;
DO $$
DECLARE
  adm uuid := gen_random_uuid();
  own uuid := gen_random_uuid();
  cli uuid := gen_random_uuid();
  prod uuid;
  sold uuid;
  opt uuid;
  o uuid;
  r jsonb;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (adm, 'adm@prueba.local', '{"role":"client"}'), (own, 'own@prueba.local', '{"role":"business"}'),
    (cli, 'cli@prueba.local', '{"role":"client"}');
  INSERT INTO public.user_roles (user_id, role, status) VALUES (adm, 'admin', 'active')
  ON CONFLICT (user_id, role) DO UPDATE SET status = 'active';
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen")
  VALUES (own, own, 'Tienda', 'x', '7830000001', 'active', now(), true);
  INSERT INTO public.products (business_id, name, price, image_url, extra_images)
  VALUES (own, 'Ensalada con vinagreta', 10, 'https://x/coco-media/merchants/a.jpg', '{https://x/coco-media/merchants/b.jpg}')
  RETURNING id INTO prod;
  INSERT INTO public.products (business_id, name, price) VALUES (own, 'Ya vendido', 10) RETURNING id INTO sold;
  INSERT INTO public.orders (client_id, business_id, delivery_address_text, delivery_location, subtotal, delivery_cost, platform_fee, total)
  VALUES (cli, own, 'x', '{"lat":0,"lng":0}', 10, 0, 0, 10) RETURNING id INTO o;
  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order) VALUES (o, sold, 1, 10);

  -- El dueño: palabra completa (con acentos, mayúsculas o plural) no; dentro de otra palabra sí.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  FOR r IN SELECT to_jsonb(t) FROM unnest(ARRAY['Brownie de MARIHUANA', 'Vapeadores surtidos', 'Arma de fuego', 'Cocaína']) t LOOP
    BEGIN
      INSERT INTO public.products (business_id, name, price) VALUES (own, r #>> '{}', 10);
      ASSERT false, 'aceptó ' || (r #>> '{}');
    EXCEPTION WHEN raise_exception THEN NULL;
    END;
  END LOOP;
  INSERT INTO public.modifier_options (business_id, name) VALUES (own, 'Porciones extra') RETURNING id INTO opt;
  BEGIN
    UPDATE public.modifier_options SET name = 'Tramadol' WHERE id = opt;
    ASSERT false, 'aceptó tramadol al editar';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.app_admin_business_catalog(own);
    ASSERT false, 'un dueño leyó la vista de administración';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- El cliente reporta una vez; repetir no duplica.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  PERFORM public.report_content(own, 'No permitido', prod);
  PERFORM public.report_content(own, 'No permitido', prod);
  PERFORM public.report_content(own, 'Fraude');

  -- Admin oculta: el reporte del producto se cierra y el dueño no puede reactivarlo ni duplicarlo.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  ASSERT (SELECT count(*) FROM public.app_admin_content_reports()) = 2, 'cola de reportes';
  PERFORM public.app_admin_moderate(own, 'product', prod, 'hide', 'Contenido no permitido');
  ASSERT (SELECT count(*) FROM public.app_admin_content_reports()) = 1, 'ocultar no cerró el reporte';
  PERFORM public.app_admin_resolve_content_report(own, NULL);
  ASSERT (SELECT count(*) FROM public.app_admin_content_reports()) = 0, 'no cerró el reporte del negocio';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  BEGIN
    UPDATE public.products SET is_available = true WHERE id = prod;
    ASSERT false, 'el dueño reactivó lo oculto';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    UPDATE public.products SET admin_hidden = false WHERE id = prod;
    ASSERT false, 'el dueño quitó el candado';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.duplicate_product(prod);
    ASSERT false, 'duplicó lo oculto';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  UPDATE public.products SET price = 11 WHERE id = prod;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  PERFORM public.app_admin_moderate(own, 'product', prod, 'show');
  RESET ROLE;
  ASSERT (SELECT is_available AND NOT admin_hidden FROM public.products WHERE id = prod), 'mostrar no restauró';

  -- Lo que el negocio ya tenía en pausa sigue en pausa al mostrarlo, aunque se eliminara con pedidos estando oculto.
  UPDATE public.products SET is_available = false WHERE id = sold;
  SET LOCAL ROLE authenticated;
  PERFORM public.app_admin_moderate(own, 'product', sold, 'hide', 'Contenido no permitido');
  PERFORM public.app_admin_moderate(own, 'product', sold, 'show');
  BEGIN
    PERFORM public.app_admin_moderate(own, 'product', sold, 'show');
    ASSERT false, 'mostró algo que no estaba oculto';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;
  ASSERT (SELECT NOT is_available AND NOT admin_hidden FROM public.products WHERE id = sold), 'activó lo que estaba en pausa';

  SET LOCAL ROLE authenticated;
  r := public.app_admin_moderate(own, 'product', prod, 'remove', 'Contenido no permitido');
  ASSERT jsonb_array_length(r -> 'files') = 2 AND NOT (r ->> 'kept')::boolean, 'fotos a borrar: ' || r::text;
  r := public.app_admin_moderate(own, 'product', sold, 'remove', 'Contenido no permitido');
  ASSERT (r ->> 'kept')::boolean, 'borró un producto con pedidos';
  PERFORM public.app_admin_moderate(own, 'option', opt, 'remove', 'Contenido no permitido');
  r := public.app_admin_business_catalog(own);
  ASSERT jsonb_array_length(r -> 'products') = 1 AND (r #>> '{products,0,hidden}')::boolean, 'catálogo: ' || r::text;
  ASSERT jsonb_array_length(r -> 'history') >= 5, 'historial';
  PERFORM public.app_admin_set_banned_word('  Pirotécnia! ', true);
  -- Lo que ya existía con una palabra recién prohibida no traba el reordenado (upsert).
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.sections (business_id, name) VALUES (own, 'Pirotecnia') RETURNING id INTO o;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.sections (id, business_id, name, position) VALUES (o, own, 'Pirotecnia', 3)
  ON CONFLICT (id) DO UPDATE SET position = excluded.position, name = excluded.name;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  ASSERT 'pirotecnia' IN (SELECT public.app_admin_banned_words()), 'no guardó la palabra';
  RESET ROLE;

  -- Sugeridos, textos de variantes, secciones y lo del negocio.
  INSERT INTO public.products (business_id, name, price, variant_names, image_url)
  VALUES (own, 'Camisa', 10, '{Talla}', 'https://x/storage/v1/object/public/coco-media/merchants/c.jpg') RETURNING id INTO prod;
  INSERT INTO public.products (business_id, name, price, image_url)
  SELECT own, 'Camisa (copia)', 10, image_url FROM public.products WHERE id = prod;
  INSERT INTO public.product_variants (product_id, value1, position) VALUES (prod, 'Chica', 1);
  INSERT INTO public.product_cross_sell_groups (origin_product_id, name, position) VALUES (prod, 'Combina con', 1)
  RETURNING id INTO opt;
  SET LOCAL ROLE authenticated;
  r := public.app_admin_business_catalog(own);
  ASSERT r #>> '{suggestions,0,name}' = 'Combina con', 'sin sugeridos';
  ASSERT jsonb_path_exists(r, '$.products[*] ? (@.details == "Talla · Chica")'), 'sin variantes: ' || (r -> 'products')::text;
  PERFORM public.app_admin_moderate(own, 'suggestion', opt, 'hide', 'Contenido no permitido');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  BEGIN
    UPDATE public.product_cross_sell_groups SET is_available = true WHERE id = opt;
    ASSERT false, 'el dueño reactivó un sugerido oculto';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  PERFORM public.app_admin_moderate(own, 'suggestion', opt, 'show');
  PERFORM public.app_admin_moderate(own, 'suggestion', opt, 'remove', 'Contenido no permitido');
  r := public.app_admin_moderate(own, 'product', prod, 'remove_images', 'Contenido no permitido');
  ASSERT jsonb_array_length(r -> 'files') = 1, 'la foto compartida no se libera: ' || r::text;
  PERFORM public.app_admin_moderate(own, 'business', NULL, 'remove_logo', 'Contenido no permitido');
  PERFORM public.app_admin_moderate(own, 'business', NULL, 'remove_cover', 'Contenido no permitido');
  PERFORM public.app_admin_moderate(own, 'business', NULL, 'remove_description', 'Contenido no permitido');
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT 1 FROM public.products WHERE business_id = own AND image_url IS NOT NULL), 'quedó la foto en la copia';

  -- Un cliente con dos reportes abiertos del negocio no impide borrar el producto ni la cuenta del dueño.
  INSERT INTO public.products (business_id, name, price) VALUES (own, 'Uno', 10) RETURNING id INTO prod;
  INSERT INTO public.products (business_id, name, price) VALUES (own, 'Dos', 10) RETURNING id INTO sold;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  PERFORM public.report_content(own, 'Fraude');
  PERFORM public.report_content(own, 'No permitido', prod);
  PERFORM public.report_content(own, 'No permitido', sold);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  DELETE FROM public.products WHERE id = prod;
  DELETE FROM public.products WHERE id = sold;
  RESET ROLE;
  ASSERT public.notification_app(adm, '{"type":"admin_content"}') = 'admin', 'el aviso no llega a la app admin';
  -- Sin pedidos (se borran arriba) la cuenta se elimina entera, con sus reportes.
  DELETE FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE business_id = own);
  DELETE FROM public.orders WHERE business_id = own;
  INSERT INTO public.products (business_id, name, price) VALUES (own, 'Tres', 10) RETURNING id INTO prod;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);
  PERFORM public.report_content(own, 'No permitido', prod);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  PERFORM public.delete_my_account();
  RESET ROLE;
  ASSERT NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = own), 'no se borró la cuenta';
  RAISE NOTICE 'OK moderación';
END $$;
ROLLBACK;
