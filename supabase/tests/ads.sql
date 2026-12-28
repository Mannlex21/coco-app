-- Anuncios: saldo, cupo del banner, revisión, clics cobrados y permisos. No deja datos (ROLLBACK). Base local:
--   docker exec -i supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/ads.sql
BEGIN;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claims', CASE WHEN u IS NULL THEN '' ELSE json_build_object('sub', u, 'role', 'authenticated')::text END, true)
$f$;
DO $$
DECLARE
  own uuid := gen_random_uuid(); own2 uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); cli2 uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
  biz uuid := gen_random_uuid(); biz2 uuid := gen_random_uuid();
  zone text; monday date; bid uuid; img text; r jsonb; ids uuid[];
BEGIN
  SELECT key INTO zone FROM public.mx_municipalities WHERE state = 'Aguascalientes' AND municipality = 'Aguascalientes';
  UPDATE public.platform_settings SET value = CASE key
    WHEN 'ad_enabled' THEN 1 WHEN 'ad_banner_week_price' THEN 100 WHEN 'ad_banner_slots' THEN 1
    WHEN 'ad_click_price' THEN 3 WHEN 'ad_min_weekly_budget' THEN 6 WHEN 'ad_slots_home_phone' THEN 1 WHEN 'ad_slots_home_wide' THEN 2 ELSE value END;
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@ads.test', '{"name":"Prueba","role":"client"}' FROM unnest(ARRAY[own, own2, cli, cli2, adm]) x;
  UPDATE public.users SET role = 'admin' WHERE id = adm;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, approved_at, "isOpen", fulfillment_modes, address_parts)
  VALUES (biz, own, 'Uno', 'Calle 1', '7830000000', 'active', now(), true, ARRAY['delivery'], '{"state":"Aguascalientes","municipality":"Aguascalientes"}'),
         (biz2, own2, 'Dos', 'Calle 2', '7830000001', 'active', now(), true, ARRAY['delivery'], '{"state":"Aguascalientes","municipality":"Aguascalientes"}');
  INSERT INTO public.business_coverage (business_id, municipality_key) VALUES (biz, zone), (biz2, zone) ON CONFLICT DO NOTHING;
  INSERT INTO public.user_addresses (user_id, name, address, address_parts, location)
  SELECT x, 'Casa', 'Calle 3', '{"state":"Aguascalientes","municipality":"Aguascalientes"}', '{"lat":0,"lng":0}' FROM unnest(ARRAY[cli, cli2]) x;

  -- Saldo: la compra entra una vez y el reembolso descuenta lo abonado.
  ASSERT public.ad_store_event(biz, 'refund', 't1') = 'missing', 'reembolso antes de la compra';
  ASSERT public.ad_store_event(biz, 'purchase', 't1', 200) = 'ok' AND public.ad_store_event(biz, 'purchase', 't1', 200) = 'known', 'compra repetida';
  ASSERT public.ad_balance(biz) = 200, 'saldo tras comprar';

  -- Banner: cupo de 1 por zona y semana, y el saldo se aparta.
  PERFORM pg_temp.as_user(own);
  monday := (public.ad_banner_quote(biz)->'weeks'->0->>'monday')::date;
  img := 'https://x/storage/v1/object/public/coco-media/merchants/' || biz || '/ads/a.jpg';
  bid := public.ad_banner_submit(biz, '2x1', 'Martes', 'order', img, monday, 1, monday + 6);
  ASSERT public.ad_balance(biz) = 100, 'el saldo no se apartó';
  ASSERT (public.ad_banner_quote(biz)->'weeks'->0->>'free')::boolean = false, 'la semana sigue libre';
  BEGIN
    PERFORM public.ad_banner_submit(biz, 'Otro', '', 'menu', img, monday, 1, monday + 6);
    ASSERT false, 'vendió de más';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.ad_banner_submit(biz, 'Ajena', '', 'menu', 'https://x/otra.jpg', monday + 7, 1, monday + 20);
    ASSERT false, 'aceptó una imagen ajena';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  -- Solo el dueño.
  PERFORM pg_temp.as_user(own2);
  BEGIN
    PERFORM public.ad_statement(biz);
    ASSERT false, 'otro negocio vio el saldo';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- Rechazar regresa el saldo y suelta la imagen.
  PERFORM pg_temp.as_user(adm);
  ASSERT jsonb_array_length(public.app_admin_ad_banners()) >= 1, 'el admin no ve el pendiente';
  ASSERT public.app_admin_review_ad(bid, false, 'Trae un código QR') = 'rejected', 'rechazo';
  ASSERT public.ad_balance(biz) = 200 AND (SELECT image_url IS NULL FROM public.ad_banners WHERE id = bid), 'el saldo no regresó';

  -- Aprobado y en su semana: lo ve el cliente de la zona.
  PERFORM pg_temp.as_user(own);
  bid := public.ad_banner_submit(biz, '2x1', 'Martes', 'order', img, monday, 1, monday + 6);
  PERFORM pg_temp.as_user(adm);
  ASSERT public.app_admin_review_ad(bid, true) = 'approved', 'aprobación';
  UPDATE public.ad_banners SET starts_on = public.ad_today(biz), offer_until = public.ad_today(biz) WHERE id = bid;
  PERFORM pg_temp.as_user(cli);
  ASSERT public.ad_home_banners() @> jsonb_build_array(jsonb_build_object('id', bid)), 'el cliente no ve el banner';
  PERFORM public.ad_seen(ARRAY[bid]);
  PERFORM public.ad_seen(ARRAY[bid]);
  PERFORM public.ad_click(biz, bid);
  PERFORM pg_temp.as_user(own);
  -- En una misma transacción las fechas empatan: se busca por id.
  SELECT e INTO r FROM jsonb_array_elements(public.ad_my_banners(biz)) e WHERE e->>'id' = bid::text;
  ASSERT r->>'state' = 'active' AND (r->>'views')::int = 1 AND (r->>'taps')::int = 1, 'resultados del banner: ' || r::text;

  -- Patrocinado: presupuesto 6 = 2 clics en la semana; un cliente cuenta una vez al día y el dueño nunca.
  PERFORM public.ad_campaign_save(biz, true, 6);
  PERFORM pg_temp.as_user(cli);
  ids := public.ad_sponsored(false, ARRAY[biz, biz2]);
  ASSERT ids = ARRAY[biz], 'patrocinados: ' || ids::text;
  PERFORM public.ad_click(biz);
  PERFORM public.ad_click(biz);
  ASSERT public.ad_balance(biz) = 97, 'cobró dos veces al mismo cliente: ' || public.ad_balance(biz);
  PERFORM pg_temp.as_user(own);
  PERFORM public.ad_click(biz);
  ASSERT public.ad_balance(biz) = 97, 'cobró un clic del dueño';
  -- El tope del día es lo que queda entre los días que faltan; con ayer libre, el segundo clic cabe en la semana.
  UPDATE public.ad_clicks SET created_at = created_at - interval '25 hours' WHERE business_id = biz AND kind = 'sponsored';
  UPDATE public.ad_campaigns SET weekly_budget = 1000 WHERE business_id = biz;
  PERFORM pg_temp.as_user(cli2);
  PERFORM public.ad_click(biz);
  ASSERT public.ad_balance(biz) = 94, 'el segundo cliente no se cobró: ' || public.ad_balance(biz);
  UPDATE public.ad_campaigns SET weekly_budget = 3 WHERE business_id = biz;
  ASSERT NOT public.ad_can_charge(biz) AND public.ad_sponsored(false, ARRAY[biz, biz2]) = '{}'::uuid[], 'pasó del presupuesto';

  -- El reembolso puede dejar saldo negativo y detiene los anuncios.
  UPDATE public.ad_campaigns SET weekly_budget = 1000 WHERE business_id = biz;
  ASSERT public.ad_store_event(biz, 'refund', 't1') = 'ok' AND public.ad_store_event(biz, 'refund', 't1') = 'known', 'reembolso';
  ASSERT public.ad_balance(biz) = -106 AND NOT public.ad_can_charge(biz), 'saldo tras reembolso: ' || public.ad_balance(biz);
  ASSERT (SELECT sum(amount) FROM public.ad_movements WHERE business_id = biz) = public.ad_balance(biz), 'movimientos no cuadran';
  -- Sin saldo, el banner que estaba saliendo se cancela; su semana ya empezó y no regresa.
  ASSERT (SELECT status = 'cancelled' AND image_url IS NULL FROM public.ad_banners WHERE id = bid), 'el banner siguió tras el reembolso';
  PERFORM pg_temp.as_user(cli);
  ASSERT NOT public.ad_home_banners() @> jsonb_build_array(jsonb_build_object('id', bid)), 'el cliente aún ve el banner';

  -- Si otro saldo cubre el reembolso, el banner se queda; si no, regresa lo que no ha salido.
  PERFORM public.ad_store_event(biz2, 'purchase', 'a', 100);
  PERFORM public.ad_store_event(biz2, 'purchase', 'b', 200);
  PERFORM pg_temp.as_user(own2);
  monday := (public.ad_banner_quote(biz2)->'weeks'->1->>'monday')::date;
  img := 'https://x/storage/v1/object/public/coco-media/merchants/' || biz2 || '/ads/a.jpg';
  bid := public.ad_banner_submit(biz2, '2x1', '', 'order', img, monday, 2, monday + 13);
  PERFORM public.ad_store_event(biz2, 'refund', 'a');
  ASSERT public.ad_balance(biz2) = 0 AND (SELECT status = 'review' FROM public.ad_banners WHERE id = bid), 'canceló un banner ya cubierto';
  PERFORM public.ad_store_event(biz2, 'refund', 'b');
  ASSERT public.ad_balance(biz2) = 0 AND (SELECT status = 'cancelled' FROM public.ad_banners WHERE id = bid), 'no regresó lo no usado: ' || public.ad_balance(biz2);

  -- Desde la app no se toca el saldo ni las tablas.
  PERFORM pg_temp.as_user(own);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.ad_store_event(biz, 'purchase', 't9', 1000);
    ASSERT false, 'el dueño se abonó saldo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.ad_move(biz, 'purchase', 1000);
    ASSERT false, 'el dueño movió el saldo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.ad_balances;
    ASSERT false, 'leyó saldos';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  ASSERT public.notification_app(own, '{"type":"ad_review"}') = 'business' AND public.notification_app(adm, '{"type":"admin_ad"}') = 'admin', 'aviso a otra app';

  RAISE NOTICE 'OK anuncios';
END $$;
ROLLBACK;
