-- Anuncios: banner semanal en el Inicio del cliente y negocios patrocinados (pago por clic), con saldo prepagado.
-- Las tablas no se leen directo: todo pasa por las funciones de abajo. Nace apagado (ad_enabled = 0).

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('ad_enabled', 0, 'Muestra los anuncios a clientes y negocios. Enciéndelo cuando los paquetes de saldo estén en las tiendas', 'Anuncios encendidos', 'bool', 0, 1),
  ('ad_banner_week_price', 150, 'Precio por semana del banner del Inicio', 'Banner: precio por semana', 'money', 0, 100000),
  ('ad_banner_slots', 5, 'Anuncios que caben en una zona en la misma semana', 'Banner: cupo por zona', 'int', 0, 50),
  ('ad_click_price', 3, 'Lo que se descuenta por cada clic en un negocio patrocinado', 'Precio por clic', 'money', 1, 1000),
  ('ad_min_weekly_budget', 30, 'Presupuesto semanal más bajo que se puede poner', 'Presupuesto mínimo', 'money', 0, 100000),
  ('ad_slots_home_phone', 1, 'Patrocinados arriba en Inicio y categorías, en teléfono', 'Inicio en teléfono', 'int', 0, 4),
  ('ad_slots_home_wide', 2, 'Patrocinados arriba en Inicio y categorías, en tablet y web', 'Inicio en tablet y web', 'int', 0, 4),
  ('ad_slots_search_phone', 1, 'Patrocinados en la búsqueda, en teléfono', 'Búsqueda en teléfono', 'int', 0, 4),
  ('ad_slots_search_wide', 1, 'Patrocinados en la búsqueda, en tablet y web', 'Búsqueda en tablet y web', 'int', 0, 4)
ON CONFLICT (key) DO NOTHING;

-- ---------- Saldo ----------
CREATE TABLE public.ad_balances (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  -- Puede quedar negativo si la tienda reembolsa una compra ya gastada.
  balance numeric(12,2) NOT NULL DEFAULT 0
);
CREATE TABLE public.ad_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('purchase', 'refund', 'click', 'banner', 'banner_return')),
  amount numeric(10,2) NOT NULL,
  -- 'purchase:<transacción>' / 'refund:<transacción>': la tienda puede avisar dos veces.
  store_ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ad_movements_business ON public.ad_movements (business_id, created_at DESC);

-- ---------- Banner y campañas ----------
CREATE TABLE public.ad_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 45),
  body text NOT NULL CHECK (char_length(body) <= 35),
  cta text NOT NULL CHECK (cta IN ('order', 'menu', 'book')),
  -- Sin imagen = terminado o rechazado: la limpieza diaria borra el archivo que ya nadie usa.
  image_url text,
  starts_on date NOT NULL,
  weeks integer NOT NULL CHECK (weeks BETWEEN 1 AND 8),
  offer_until date NOT NULL,
  total numeric(10,2) NOT NULL,
  zones text[] NOT NULL,
  status text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'approved', 'rejected', 'expired')),
  reject_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX ad_banners_status ON public.ad_banners (status, starts_on);
CREATE INDEX ad_banners_business ON public.ad_banners (business_id, created_at DESC);

CREATE TABLE public.ad_campaigns (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT false,
  weekly_budget numeric(10,2) NOT NULL DEFAULT 0 CHECK (weekly_budget >= 0)
);

-- Vistas por cliente y día: con ellas se turnan los anuncios y se arman los resultados.
CREATE TABLE public.ad_views (
  kind text NOT NULL CHECK (kind IN ('banner', 'sponsored')),
  -- El banner, o el negocio si es patrocinado.
  ad_id uuid NOT NULL,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  views integer NOT NULL DEFAULT 1,
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, ad_id, client_id, day)
);
CREATE INDEX ad_views_business ON public.ad_views (business_id, day);

CREATE TABLE public.ad_clicks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('banner', 'sponsored')),
  ad_id uuid NOT NULL,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  cost numeric(10,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ad_clicks_client ON public.ad_clicks (business_id, client_id, created_at);
CREATE INDEX ad_clicks_business ON public.ad_clicks (business_id, kind, created_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ad_balances', 'ad_movements', 'ad_banners', 'ad_campaigns', 'ad_views', 'ad_clicks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;

-- ---------- Ayudas internas ----------
CREATE FUNCTION public.ad_today(p_business uuid) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM public.businesses WHERE id = p_business), 'America/Mexico_City'))::date
$$;

CREATE FUNCTION public.ad_balance(p_business uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT balance FROM public.ad_balances WHERE business_id = p_business), 0)
$$;

-- El único que mueve el saldo. false = esa compra o reembolso ya estaba anotado.
CREATE FUNCTION public.ad_move(p_business uuid, p_kind text, p_amount numeric, p_ref text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.ad_movements (business_id, kind, amount, store_ref) VALUES (p_business, p_kind, p_amount, p_ref)
  ON CONFLICT (store_ref) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public.ad_balances AS b (business_id, balance) VALUES (p_business, p_amount)
  ON CONFLICT (business_id) DO UPDATE SET balance = b.balance + excluded.balance;
  RETURN true;
END $$;

-- Compra o reembolso avisado por la tienda (solo el webhook, con service_role).
CREATE FUNCTION public.ad_store_event(p_business uuid, p_type text, p_transaction text, p_amount numeric DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  bought public.ad_movements;
BEGIN
  IF coalesce(p_transaction, '') = '' OR NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business) THEN
    RAISE EXCEPTION 'Compra sin negocio o sin transacción';
  END IF;
  IF p_type = 'purchase' THEN
    IF coalesce(p_amount, 0) <= 0 THEN
      RAISE EXCEPTION 'Monto no válido';
    END IF;
    RETURN CASE WHEN public.ad_move(p_business, 'purchase', p_amount, 'purchase:' || p_transaction) THEN 'ok' ELSE 'known' END;
  END IF;
  -- Se descuenta lo que se abonó, del negocio que lo recibió.
  SELECT * INTO bought FROM public.ad_movements WHERE store_ref = 'purchase:' || p_transaction;
  IF NOT FOUND THEN
    -- La tienda reintenta: el reembolso no debe perderse si llega antes que la compra.
    RETURN 'missing';
  END IF;
  RETURN CASE WHEN public.ad_move(bought.business_id, 'refund', -bought.amount, 'refund:' || p_transaction) THEN 'ok' ELSE 'known' END;
END $$;

CREATE FUNCTION public.ad_zones(p_business uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(municipality_key), '{}') FROM public.business_coverage WHERE business_id = p_business
$$;

-- Hay lugar esa semana en todas las zonas del negocio.
CREATE FUNCTION public.ad_week_free(p_zones text[], p_monday date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.platform_setting('ad_banner_slots') > 0 AND NOT EXISTS (
    SELECT 1 FROM unnest(p_zones) z
    WHERE (SELECT count(*) FROM public.ad_banners b
           WHERE b.status IN ('review', 'approved') AND z = ANY (b.zones)
             AND b.starts_on <= p_monday AND b.starts_on + b.weeks * 7 > p_monday)
          >= public.platform_setting('ad_banner_slots'))
$$;

CREATE FUNCTION public.ad_owner_check(p_business uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_business_owner(p_business) THEN
    RAISE EXCEPTION 'Solo el dueño puede manejar los anuncios';
  END IF;
END $$;

-- ---------- Banner: dueño ----------
CREATE FUNCTION public.ad_banner_quote(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zones text[] := public.ad_zones(p_business);
  monday date := date_trunc('week', public.ad_today(p_business))::date;
BEGIN
  PERFORM public.ad_owner_check(p_business);
  RETURN jsonb_build_object(
    'price', public.platform_setting('ad_banner_week_price'),
    'balance', public.ad_balance(p_business),
    'zones', cardinality(zones),
    -- Se compra a partir del lunes que viene: antes hay que revisarlo.
    'weeks', (SELECT jsonb_agg(jsonb_build_object('monday', monday + i * 7, 'free', public.ad_week_free(zones, monday + i * 7)) ORDER BY i)
              FROM generate_series(1, 20) i));
END $$;

CREATE FUNCTION public.ad_banner_submit(
  p_business uuid, p_title text, p_body text, p_cta text, p_image_url text,
  p_starts_on date, p_weeks integer, p_offer_until date
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zones text[] := public.ad_zones(p_business);
  cost numeric;
  week date;
  bid uuid;
BEGIN
  PERFORM public.ad_owner_check(p_business);
  IF public.platform_setting('ad_enabled') <> 1 THEN
    RAISE EXCEPTION 'Los anuncios no están disponibles por ahora';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business AND status = 'active')
     OR public.billing_blocked(p_business, NULL) THEN
    RAISE EXCEPTION 'Tu negocio no puede anunciarse por ahora';
  END IF;
  IF cardinality(zones) = 0 THEN
    RAISE EXCEPTION 'Agrega tus zonas de entrega antes de anunciarte';
  END IF;
  -- Solo una imagen subida a la carpeta de anuncios de este negocio.
  IF p_image_url IS NULL OR position('/coco-media/merchants/' || p_business || '/ads/' IN p_image_url) = 0 THEN
    RAISE EXCEPTION 'Sube la imagen del anuncio';
  END IF;
  IF p_starts_on IS NULL OR extract(isodow FROM p_starts_on) <> 1 OR p_starts_on <= public.ad_today(p_business) THEN
    RAISE EXCEPTION 'Elige el lunes en que empieza';
  END IF;
  IF p_weeks IS NULL OR p_weeks NOT BETWEEN 1 AND 8 THEN
    RAISE EXCEPTION 'Elige de 1 a 8 semanas';
  END IF;
  IF p_offer_until IS NULL OR p_offer_until < p_starts_on + (p_weeks - 1) * 7 THEN
    RAISE EXCEPTION 'No puedes comprar semanas posteriores al fin de tu oferta';
  END IF;
  -- De uno en uno: dos envíos a la vez no venden el mismo lugar.
  PERFORM pg_advisory_xact_lock(hashtext('coco.ad_slots'));
  FOR week IN SELECT p_starts_on + i * 7 FROM generate_series(0, p_weeks - 1) i LOOP
    IF NOT public.ad_week_free(zones, week) THEN
      RAISE EXCEPTION 'La semana del % ya está llena', to_char(week, 'DD/MM');
    END IF;
  END LOOP;
  cost := public.platform_setting('ad_banner_week_price') * p_weeks;
  PERFORM 1 FROM public.ad_balances WHERE business_id = p_business FOR UPDATE;
  IF public.ad_balance(p_business) < cost THEN
    RAISE EXCEPTION 'No te alcanza el saldo para anuncios';
  END IF;
  PERFORM public.ad_move(p_business, 'banner', -cost);
  INSERT INTO public.ad_banners (business_id, title, body, cta, image_url, starts_on, weeks, offer_until, total, zones)
  VALUES (p_business, btrim(p_title), btrim(coalesce(p_body, '')), p_cta, p_image_url, p_starts_on, p_weeks, p_offer_until, cost, zones)
  RETURNING id INTO bid;
  PERFORM public.notify_admins('admin_ad', 'Anuncio por revisar', (SELECT name FROM public.businesses WHERE id = p_business) || ' envió un anuncio.');
  RETURN bid;
END $$;

CREATE FUNCTION public.ad_my_banners(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ad_owner_check(p_business);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'title', b.title, 'createdAt', b.created_at, 'startsOn', b.starts_on,
      'endsOn', least(b.starts_on + b.weeks * 7 - 1, b.offer_until), 'total', b.total, 'rejectReason', b.reject_reason,
      'state', CASE
        WHEN b.status <> 'approved' THEN b.status
        WHEN public.ad_today(p_business) < b.starts_on THEN 'scheduled'
        WHEN public.ad_today(p_business) <= least(b.starts_on + b.weeks * 7 - 1, b.offer_until) THEN 'active'
        ELSE 'finished' END,
      'views', (SELECT coalesce(sum(v.views), 0) FROM public.ad_views v WHERE v.kind = 'banner' AND v.ad_id = b.id),
      'taps', (SELECT count(*) FROM public.ad_clicks c WHERE c.kind = 'banner' AND c.ad_id = b.id),
      'orders', (SELECT count(DISTINCT o.id) FROM public.ad_clicks c JOIN public.orders o
                   ON o.client_id = c.client_id AND o.business_id = c.business_id AND o.status <> 'cancelled'
                  AND o.created_at >= c.created_at AND o.created_at < c.created_at + interval '24 hours'
                 WHERE c.kind = 'banner' AND c.ad_id = b.id)
    ) ORDER BY b.created_at DESC), '[]'::jsonb)
  FROM public.ad_banners b WHERE b.business_id = p_business);
END $$;

-- ---------- Banner: administrador ----------
CREATE FUNCTION public.ad_banner_close(p_id uuid, p_status text, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  b public.ad_banners;
BEGIN
  UPDATE public.ad_banners SET status = p_status, reject_reason = p_reason, image_url = NULL, reviewed_at = now()
  WHERE id = p_id AND status = 'review' RETURNING * INTO b;
  IF FOUND THEN
    PERFORM public.ad_move(b.business_id, 'banner_return', b.total);
  END IF;
END $$;

CREATE FUNCTION public.app_admin_ad_banners() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'businessId', b.business_id, 'businessName', n.name, 'title', b.title, 'body', b.body, 'cta', b.cta,
      'imageUrl', b.image_url, 'startsOn', b.starts_on, 'weeks', b.weeks, 'offerUntil', b.offer_until, 'total', b.total,
      'zones', (SELECT jsonb_agg(public.zone_label(z)) FROM unnest(b.zones) z)
    ) ORDER BY b.starts_on, b.created_at), '[]'::jsonb)
  FROM public.ad_banners b JOIN public.businesses n ON n.id = b.business_id WHERE b.status = 'review');
END $$;

CREATE FUNCTION public.app_admin_review_ad(p_id uuid, p_approve boolean, p_reason text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  b public.ad_banners;
  outcome text;
  owner uuid;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO b FROM public.ad_banners WHERE id = p_id AND status = 'review' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ese anuncio ya se revisó';
  END IF;
  IF p_approve AND b.starts_on <= public.ad_today(b.business_id) THEN
    PERFORM public.ad_banner_close(p_id, 'expired', NULL);
    outcome := 'expired';
  ELSIF p_approve THEN
    UPDATE public.ad_banners SET status = 'approved', reviewed_at = now() WHERE id = p_id;
    outcome := 'approved';
  ELSE
    IF btrim(coalesce(p_reason, '')) = '' THEN
      RAISE EXCEPTION 'Escribe por qué se rechaza';
    END IF;
    PERFORM public.ad_banner_close(p_id, 'rejected', btrim(p_reason));
    outcome := 'rejected';
  END IF;
  PERFORM public.admin_log('ad_review', 'business', b.business_id::text, jsonb_build_object('banner', p_id, 'result', outcome, 'reason', p_reason));
  SELECT "ownerId" INTO owner FROM public.businesses WHERE id = b.business_id;
  PERFORM public.send_push(ARRAY[owner],
    CASE outcome WHEN 'approved' THEN 'Tu anuncio fue aprobado' WHEN 'rejected' THEN 'Tu anuncio fue rechazado' ELSE 'Tu anuncio venció' END,
    CASE outcome WHEN 'approved' THEN 'Saldrá a partir del ' || to_char(b.starts_on, 'DD/MM') || '.'
                 WHEN 'rejected' THEN btrim(p_reason) || ' Tu saldo regresó.'
                 ELSE 'No se revisó a tiempo. Tu saldo regresó.' END,
    jsonb_build_object('type', 'ad_review', 'businessId', b.business_id));
  RETURN outcome;
END $$;

-- Cada hora: lo que no se aprobó a tiempo regresa el saldo y lo terminado suelta su imagen.
CREATE FUNCTION public.ad_daily() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ad_banner_close(id, 'expired', NULL) FROM public.ad_banners
  WHERE status = 'review' AND starts_on <= public.ad_today(business_id);
  UPDATE public.ad_banners SET image_url = NULL
  WHERE status = 'approved' AND image_url IS NOT NULL
    AND public.ad_today(business_id) > least(starts_on + weeks * 7 - 1, offer_until);
END $$;
SELECT cron.schedule('ads-daily', '7 * * * *', $$SELECT public.ad_daily()$$);

-- ---------- Patrocinados: dueño ----------
-- Lo gastado desde el lunes y hoy, en la zona horaria del negocio.
CREATE FUNCTION public.ad_spent(p_business uuid, OUT week numeric, OUT today numeric, OUT days_left integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH t AS (
    SELECT public.ad_today(p_business) AS d,
           coalesce((SELECT timezone FROM public.businesses WHERE id = p_business), 'America/Mexico_City') AS tz
  )
  SELECT coalesce(sum(c.cost), 0),
         coalesce(sum(c.cost) FILTER (WHERE (c.created_at AT TIME ZONE t.tz)::date = t.d), 0),
         8 - extract(isodow FROM t.d)::int
  FROM t LEFT JOIN public.ad_clicks c ON c.business_id = p_business AND c.kind = 'sponsored'
    AND c.created_at >= date_trunc('week', t.d::timestamp) AT TIME ZONE t.tz
  GROUP BY t.d
$$;

-- Puede salir patrocinado y cobrar un clic más: hay saldo y presupuesto, y hoy no llegó a su tope
-- (lo que queda de la semana entre los días que faltan).
CREATE FUNCTION public.ad_can_charge(p_business uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.platform_setting('ad_enabled') = 1
    AND EXISTS (
      SELECT 1 FROM public.ad_campaigns c
      JOIN public.businesses b ON b.id = c.business_id
      CROSS JOIN public.ad_spent(c.business_id) s
      WHERE c.business_id = p_business AND c.active AND b.status = 'active' AND b."isOpen"
        AND NOT public.billing_blocked(c.business_id, NULL)
        AND public.ad_balance(c.business_id) >= public.platform_setting('ad_click_price')
        AND s.week + public.platform_setting('ad_click_price') <= c.weekly_budget
        AND s.today < (c.weekly_budget - (s.week - s.today)) / s.days_left)
$$;

CREATE FUNCTION public.ad_campaign_save(p_business uuid, p_active boolean, p_budget numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ad_owner_check(p_business);
  IF p_active AND public.platform_setting('ad_enabled') <> 1 THEN
    RAISE EXCEPTION 'Los anuncios no están disponibles por ahora';
  END IF;
  IF p_active AND (p_budget IS NULL OR p_budget < greatest(public.platform_setting('ad_min_weekly_budget'), public.platform_setting('ad_click_price'))) THEN
    RAISE EXCEPTION 'El presupuesto mínimo por semana es $%',
      to_char(greatest(public.platform_setting('ad_min_weekly_budget'), public.platform_setting('ad_click_price')), 'FM999990.00');
  END IF;
  INSERT INTO public.ad_campaigns (business_id, active, weekly_budget) VALUES (p_business, p_active, coalesce(p_budget, 0))
  ON CONFLICT (business_id) DO UPDATE SET active = excluded.active, weekly_budget = excluded.weekly_budget;
END $$;

CREATE FUNCTION public.ad_campaign_summary(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tz text := coalesce((SELECT timezone FROM public.businesses WHERE id = p_business), 'America/Mexico_City');
  since timestamptz := date_trunc('week', public.ad_today(p_business)::timestamp) AT TIME ZONE tz;
  c public.ad_campaigns;
  result jsonb;
BEGIN
  PERFORM public.ad_owner_check(p_business);
  SELECT * INTO c FROM public.ad_campaigns WHERE business_id = p_business;
  WITH clicks AS (
    SELECT * FROM public.ad_clicks WHERE business_id = p_business AND kind = 'sponsored' AND created_at >= since
  ), bought AS (
    SELECT DISTINCT o.id, o.subtotal FROM clicks k JOIN public.orders o
      ON o.client_id = k.client_id AND o.business_id = k.business_id AND o.status <> 'cancelled'
     AND o.created_at >= k.created_at AND o.created_at < k.created_at + interval '24 hours'
  )
  SELECT jsonb_build_object(
    'active', coalesce(c.active, false), 'budget', coalesce(c.weekly_budget, 0),
    'price', public.platform_setting('ad_click_price'), 'minBudget', public.platform_setting('ad_min_weekly_budget'),
    'balance', public.ad_balance(p_business),
    'views', (SELECT coalesce(sum(views), 0) FROM public.ad_views WHERE business_id = p_business AND kind = 'sponsored' AND day >= (since AT TIME ZONE tz)::date),
    'clicks', (SELECT count(*) FROM clicks),
    'spent', (SELECT coalesce(sum(cost), 0) FROM clicks),
    'orders', (SELECT count(*) FROM bought),
    'sold', (SELECT coalesce(sum(subtotal), 0) FROM bought)
  ) INTO result;
  RETURN result;
END $$;

-- Saldo y movimientos; los clics van juntos por semana.
CREATE FUNCTION public.ad_statement(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.ad_owner_check(p_business);
  RETURN jsonb_build_object(
    'balance', public.ad_balance(p_business),
    'movements', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'amount', amount, 'at', at, 'count', n) ORDER BY at DESC), '[]'::jsonb)
      FROM (
        SELECT kind, sum(amount) AS amount, max(created_at) AS at, count(*) AS n
        FROM public.ad_movements WHERE business_id = p_business
        GROUP BY kind, CASE WHEN kind = 'click' THEN date_trunc('week', created_at)::text ELSE id::text END
        ORDER BY max(created_at) DESC LIMIT 50
      ) m));
END $$;

-- ---------- Cliente ----------
CREATE FUNCTION public.ad_home_banners() RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(x.banner ORDER BY x.mine, x.week_views, random()), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object('id', a.id, 'businessId', a.business_id, 'businessName', b.name, 'title', a.title,
             'body', a.body, 'cta', a.cta, 'imageUrl', a.image_url) AS banner,
      (SELECT coalesce(sum(v.views), 0) FROM public.ad_views v WHERE v.kind = 'banner' AND v.ad_id = a.id AND v.client_id = auth.uid()) AS mine,
      (SELECT coalesce(sum(v.views), 0) FROM public.ad_views v WHERE v.kind = 'banner' AND v.ad_id = a.id
         AND v.day >= date_trunc('week', now())::date) AS week_views
    FROM public.ad_banners a JOIN public.businesses b ON b.id = a.business_id
    WHERE public.platform_setting('ad_enabled') = 1 AND a.status = 'approved' AND a.image_url IS NOT NULL
      AND public.ad_today(a.business_id) BETWEEN a.starts_on AND least(a.starts_on + a.weeks * 7 - 1, a.offer_until)
      AND b.status = 'active' AND b."isOpen" AND NOT public.billing_blocked(b.id, NULL)
      AND public.user_scope_key(auth.uid()) = ANY (a.zones)
      AND public.business_serves(b.id, public.user_scope_key(auth.uid()))
  ) x
$$;

-- Cuáles de los negocios que la pantalla ya muestra (categoría, filtros o búsqueda) van arriba como patrocinados:
-- primero el que este cliente ha visto menos; en empate, al azar.
CREATE FUNCTION public.ad_sponsored(p_wide boolean, p_ids uuid[], p_search boolean DEFAULT false) RETURNS uuid[]
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(x.id ORDER BY x.seen, x.tie), '{}')
  FROM (
    SELECT b.id, random() AS tie,
      (SELECT coalesce(sum(v.views), 0) FROM public.ad_views v WHERE v.kind = 'sponsored' AND v.ad_id = b.id AND v.client_id = auth.uid()) AS seen
    FROM public.ad_campaigns c JOIN public.businesses b ON b.id = c.business_id
    WHERE c.active AND b.id = ANY (p_ids)
      AND public.business_serves(b.id, public.user_scope_key(auth.uid()))
      AND public.ad_can_charge(b.id)
    ORDER BY seen, tie
    LIMIT public.platform_setting('ad_slots_' || CASE WHEN p_search THEN 'search' ELSE 'home' END
                                  || CASE WHEN p_wide THEN '_wide' ELSE '_phone' END)::int
  ) x
$$;

-- Lo que estuvo un segundo en pantalla. Repetirlo antes de 5 minutos no suma.
CREATE FUNCTION public.ad_seen(p_banners uuid[] DEFAULT '{}', p_sponsored uuid[] DEFAULT '{}') RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.ad_views AS v (kind, ad_id, business_id, client_id, day)
  SELECT s.kind, s.ad_id, s.business_id, auth.uid(), public.ad_today(s.business_id)
  FROM (
    SELECT 'banner' AS kind, a.id AS ad_id, a.business_id FROM public.ad_banners a
    WHERE a.id = ANY (p_banners[1:10]) AND a.status = 'approved' AND a.image_url IS NOT NULL
    UNION ALL
    SELECT 'sponsored', c.business_id, c.business_id FROM public.ad_campaigns c
    WHERE c.business_id = ANY (p_sponsored[1:10]) AND c.active
  ) s
  WHERE auth.uid() IS NOT NULL
  ON CONFLICT (kind, ad_id, client_id, day) DO UPDATE SET views = v.views + 1, last_at = now()
    WHERE v.last_at < now() - interval '5 minutes'
$$;

-- El cliente abrió un anuncio. Nunca falla para él: si no se puede cobrar, entra igual al negocio.
CREATE FUNCTION public.ad_click(p_business uuid, p_banner uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
  price numeric;
BEGIN
  -- El dueño y sus trabajadores no cuentan.
  IF uid IS NULL OR public.is_business_member(p_business) THEN
    RETURN;
  END IF;
  IF p_banner IS NOT NULL THEN
    INSERT INTO public.ad_clicks (kind, ad_id, business_id, client_id)
    SELECT 'banner', a.id, a.business_id, uid FROM public.ad_banners a
    WHERE a.id = p_banner AND a.business_id = p_business AND a.status = 'approved' AND a.image_url IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.ad_clicks k WHERE k.business_id = p_business AND k.client_id = uid
                        AND k.kind = 'banner' AND k.ad_id = p_banner AND k.created_at > now() - interval '10 minutes');
    RETURN;
  END IF;
  -- Los clics de un negocio se cobran de uno en uno: si queda para uno y llegan dos, se cobra uno.
  PERFORM 1 FROM public.ad_campaigns WHERE business_id = p_business FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.ad_clicks k WHERE k.business_id = p_business AND k.client_id = uid
                            AND k.kind = 'sponsored' AND k.created_at > now() - interval '24 hours') THEN
    RETURN;
  END IF;
  PERFORM 1 FROM public.ad_balances WHERE business_id = p_business FOR UPDATE;
  IF NOT public.business_serves(p_business, public.user_scope_key(uid)) OR NOT public.ad_can_charge(p_business) THEN
    RETURN;
  END IF;
  price := public.platform_setting('ad_click_price');
  INSERT INTO public.ad_clicks (kind, ad_id, business_id, client_id, cost) VALUES ('sponsored', p_business, p_business, uid, price);
  PERFORM public.ad_move(p_business, 'click', -price);
END $$;

-- ---------- Avisos: a qué app llegan ----------
DO $$
DECLARE
  old text := replace(pg_get_functiondef('public.notification_app(uuid,jsonb)'::regprocedure), E'\r', '');
  def text := replace(replace(old, '''staff_status'') THEN', '''staff_status'', ''ad_review'') THEN'), '''admin_review'') THEN', '''admin_review'', ''admin_ad'') THEN');
BEGIN
  IF position('''ad_review''' IN def) = 0 OR position('''admin_ad''' IN def) = 0 THEN
    RAISE EXCEPTION 'notification_app cambió: ajusta esta migración';
  END IF;
  EXECUTE def;
END $$;

-- ---------- Permisos ----------
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'ad\_%' OR p.proname IN ('app_admin_ad_banners', 'app_admin_review_ad'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    IF f.proname IN ('ad_banner_quote', 'ad_banner_submit', 'ad_my_banners', 'ad_campaign_save', 'ad_campaign_summary',
                     'ad_statement', 'ad_home_banners', 'ad_sponsored', 'ad_seen', 'ad_click',
                     'app_admin_ad_banners', 'app_admin_review_ad') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
    END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.ad_store_event(uuid, text, text, numeric) TO service_role;
