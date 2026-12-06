-- app-driver, segunda tanda: cuenta suspendida, presencia, ofertas con vencimiento y distancia,
-- soltar con motivo, incidencias, turno, estadisticas, corte semanal, PIN de entrega y calificaciones.

-- =========================================================================================
-- 1. Cuenta suspendida: no puede ponerse En linea ni tomar ofertas
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.driver_availability_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_online AND EXISTS (
    SELECT 1 FROM public.users WHERE id = NEW.driver_id AND status = 'suspended'
  ) THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_availability_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS driver_availability_guard ON public.driver_availability;
CREATE TRIGGER driver_availability_guard BEFORE INSERT OR UPDATE OF is_online
  ON public.driver_availability
  FOR EACH ROW EXECUTE FUNCTION public.driver_availability_guard();

-- =========================================================================================
-- 2. Presencia: "En linea" caduca si la app deja de dar senales
-- =========================================================================================
-- La app manda un latido cada minuto con ella abierta. Elegible para ofertas y asignacion =
-- latido de los ultimos driver_presence_ttl() (generoso: con la app en segundo plano los
-- temporizadores se detienen). Pasados 30 minutos sin latido y sin pedido en curso, un cron lo
-- pasa a "Fuera de linea".
CREATE TABLE IF NOT EXISTS public.driver_presence (
  driver_id    uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_presence ENABLE ROW LEVEL SECURITY; -- sin politicas: solo las funciones

CREATE OR REPLACE FUNCTION public.driver_presence_ttl() RETURNS interval
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT interval '10 minutes' $$;

CREATE OR REPLACE FUNCTION public.driver_heartbeat() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede reportar presencia';
  END IF;
  INSERT INTO public.driver_presence (driver_id, last_seen_at) VALUES (auth.uid(), now())
  ON CONFLICT (driver_id) DO UPDATE SET last_seen_at = now();
END $$;
REVOKE ALL ON FUNCTION public.driver_heartbeat() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_heartbeat() TO authenticated;

CREATE OR REPLACE FUNCTION public.expire_stale_drivers() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.driver_availability a
  SET is_online = false, updated_at = now()
  WHERE a.is_online
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.driver_id = a.driver_id AND o.status IN ('assigned', 'in_transit')
    )
    AND (
      coalesce((SELECT p.last_seen_at FROM public.driver_presence p WHERE p.driver_id = a.driver_id), a.updated_at)
        < now() - interval '30 minutes'
      OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = a.driver_id AND u.status = 'suspended')
    )
$$;
REVOKE ALL ON FUNCTION public.expire_stale_drivers() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('expire-stale-drivers', '*/5 * * * *', $$SELECT public.expire_stale_drivers()$$);

-- Elegibles: propios (en linea, con senal, sin pausa, en turno, no suspendidos) ...
CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  JOIN public.businesses b ON b.id = bd.business_id
  JOIN public.driver_availability a ON a.driver_id = bd.driver_id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = bd.driver_id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  JOIN public.users u ON u.id = bd.driver_id AND u.status <> 'suspended'
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
    AND NOT bd.paused AND public.is_on_shift(bd.schedule, b.timezone)
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

-- ... e independientes (en linea, con senal, libres, fuera de turno, no suspendidos).
CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = u.id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  WHERE u.role = 'driver' AND u.status <> 'suspended'
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.driver_id = u.id AND o.status IN ('assigned', 'in_transit')
    )
    AND NOT public.driver_on_shift(u.id)
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;

-- =========================================================================================
-- 3. Ofertas con vencimiento y distancia
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.offer_ttl() RETURNS interval
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT interval '90 seconds' $$;

ALTER TABLE public.order_offers
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '90 seconds';

-- Distancia en km entre dos {lat,lng}; NULL si falta alguna o es (0,0).
CREATE OR REPLACE FUNCTION public.geo_distance_km(a jsonb, b jsonb) RETURNS numeric
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN a IS NULL OR b IS NULL
      OR a->>'lat' IS NULL OR a->>'lng' IS NULL OR b->>'lat' IS NULL OR b->>'lng' IS NULL
      OR ((a->>'lat')::float = 0 AND (a->>'lng')::float = 0)
      OR ((b->>'lat')::float = 0 AND (b->>'lng')::float = 0)
    THEN NULL
    ELSE round((6371 * 2 * asin(sqrt(
      power(sin(radians(((b->>'lat')::float - (a->>'lat')::float) / 2)), 2)
      + cos(radians((a->>'lat')::float)) * cos(radians((b->>'lat')::float))
        * power(sin(radians(((b->>'lng')::float - (a->>'lng')::float) / 2)), 2)
    )))::numeric, 1)
  END
$$;

-- Una oferta vencida se renueva solo si se vuelve a ofrecer; las vigentes no se repiten.
CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.delivery_cost, b.name AS business_name INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id)
    SELECT p_order_id, d FROM public.available_independents() AS d
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = now() + public.offer_ttl(), offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    'Pedido disponible',
    ord.business_name || ' · Envío $' || to_char(ord.delivery_cost, 'FM999990.00'),
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;
REVOKE ALL ON FUNCTION public.offer_to_independents(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.offer_order_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  total integer;
BEGIN
  SELECT business_id, status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*) INTO total FROM public.order_offers
  WHERE order_id = p_order_id AND expires_at > now();
  IF total = 0 THEN
    RAISE EXCEPTION 'No hay repartidores independientes disponibles';
  END IF;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.offer_order_to_independents(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offer_order_to_independents(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id)
    SELECT o.id, NEW.driver_id
    FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL
      AND (
        b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = now() + public.offer_ttl(), offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_online_offers() FROM PUBLIC, anon, authenticated;

-- Tomar una oferta: cuenta activa, oferta vigente, en linea, libre y fuera de turno.
CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede tomar pedidos';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND status = 'suspended') THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND is_online
  ) THEN
    RAISE EXCEPTION 'Ponte en línea para tomar pedidos';
  END IF;
  IF public.driver_on_shift(auth.uid()) THEN
    RAISE EXCEPTION 'Estás en turno con tu negocio';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = auth.uid() AND bd.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND independent_mode
  ) THEN
    RAISE EXCEPTION 'Activa el modo independiente para tomar pedidos de otros negocios';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un pedido en curso';
  END IF;

  SELECT o.business_id, o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers
    WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'La oferta venció';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Repartidor asignado',
    driver_name || ' tomó el pedido',
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

-- Ofertas vigentes de este repartidor, sin datos del cliente (ver 2400). Suma: ubicacion del
-- negocio, distancia negocio -> cliente (calculada aqui, sin revelar la direccion) y vencimiento.
DROP FUNCTION IF EXISTS public.driver_offers(uuid);
CREATE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  business_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  subtotal numeric,
  delivery_cost numeric,
  total numeric,
  business_name text,
  business_address text,
  business_phone text,
  business_logo_url text,
  business_location jsonb,
  delivery_distance_km numeric,
  offer_expires_at timestamptz,
  items jsonb
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         b.name, b.address, b.phone, b."logoUrl", b.location,
         public.geo_distance_km(b.location, o.delivery_location),
         f.expires_at,
         coalesce((
           SELECT jsonb_agg(jsonb_build_object(
             'id', oi.id,
             'order_id', oi.order_id,
             'product_id', oi.product_id,
             'product_name', coalesce(oi.product_name, p.name),
             'quantity', oi.quantity,
             'price_at_order', oi.price_at_order,
             'selected_modifiers', oi.selected_modifiers
           ) ORDER BY oi.created_at)
           FROM public.order_items oi
           LEFT JOIN public.products p ON p.id = oi.product_id
           WHERE oi.order_id = o.id
         ), '[]'::jsonb)
  FROM public.orders o
  JOIN public.businesses b ON b.id = o.business_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

-- =========================================================================================
-- 4. Soltar un pedido con motivo e incidencias
-- =========================================================================================
DROP FUNCTION IF EXISTS public.driver_release_order(uuid);
CREATE FUNCTION public.driver_release_order(p_order_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'assigned' THEN
    RAISE EXCEPTION 'Solo puedes soltar un pedido que aún no recoges';
  END IF;

  PERFORM set_config('coco.driver_release', 'on', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = p_order_id;

  SELECT coalesce(name, 'El repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Pedido liberado',
    driver_name || ' soltó el pedido: ' || left(btrim(p_reason), 120),
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.driver_release_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_release_order(uuid, text) TO authenticated;

CREATE TABLE IF NOT EXISTS public.order_incidents (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('client_unreachable', 'wrong_address', 'business_delay', 'other')),
  note       text CHECK (note IS NULL OR char_length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_incidents_order_idx ON public.order_incidents (order_id);
ALTER TABLE public.order_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_incidents_select ON public.order_incidents;
CREATE POLICY order_incidents_select ON public.order_incidents FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_incidents.order_id AND public.is_business_owner(o.business_id)
    )
  );

CREATE OR REPLACE FUNCTION public.driver_report_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  label text;
BEGIN
  SELECT o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo puedes reportar un problema de un pedido tuyo en curso';
  END IF;

  INSERT INTO public.order_incidents (order_id, driver_id, kind, note)
  VALUES (p_order_id, auth.uid(), p_kind, nullif(btrim(coalesce(p_note, '')), ''));

  label := CASE p_kind
    WHEN 'client_unreachable' THEN 'El cliente no contesta'
    WHEN 'wrong_address' THEN 'La dirección no existe o es incorrecta'
    WHEN 'business_delay' THEN 'El pedido no está listo en el negocio'
    ELSE 'Problema con el pedido'
  END;
  PERFORM public.send_push(
    ARRAY[ord.owner_id], 'Problema con un pedido',
    label || coalesce(': ' || left(nullif(btrim(coalesce(p_note, '')), ''), 100), ''),
    jsonb_build_object('type', 'order_incident', 'orderId', p_order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.driver_report_problem(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_report_problem(uuid, text, text) TO authenticated;

-- =========================================================================================
-- 5. Turno del repartidor propio
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.my_shift_status() RETURNS TABLE (business_id uuid, on_shift boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.business_id, public.is_on_shift(bd.schedule, b.timezone)
  FROM public.business_drivers bd JOIN public.businesses b ON b.id = bd.business_id
  WHERE bd.driver_id = auth.uid() AND bd.status = 'active' AND NOT bd.paused
$$;
REVOKE ALL ON FUNCTION public.my_shift_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_shift_status() TO authenticated;

-- =========================================================================================
-- 6. Estadisticas agregadas (hoy / semana desde el lunes / mes), hora de Mexico central
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.driver_stats() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH t AS (SELECT now() AT TIME ZONE 'America/Mexico_City' AS n),
  d AS (
    SELECT o.delivery_cost, o.driver_type,
           o.delivered_at AT TIME ZONE 'America/Mexico_City' AS at
    FROM public.orders o
    WHERE o.driver_id = auth.uid() AND o.status = 'delivered' AND o.delivered_at IS NOT NULL
  ),
  p AS (
    SELECT 'today' AS k, date_trunc('day', n) AS s FROM t
    UNION ALL SELECT 'week', date_trunc('week', n) FROM t
    UNION ALL SELECT 'month', date_trunc('month', n) FROM t
  )
  SELECT jsonb_object_agg(p.k, jsonb_build_object(
    'deliveries', (SELECT count(*) FROM d WHERE d.at >= p.s),
    'independent_earnings',
      (SELECT coalesce(sum(d.delivery_cost), 0) FROM d WHERE d.at >= p.s AND d.driver_type = 'independent')
  ))
  FROM p
$$;
REVOKE ALL ON FUNCTION public.driver_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_stats() TO authenticated;

-- =========================================================================================
-- 7. Corte semanal de independientes
-- =========================================================================================
-- Montos y plazo en un solo lugar (igual que PLATFORM en shared/constants). Los cobros se
-- activan en el mes 5: hasta entonces el corte es informativo.
CREATE OR REPLACE FUNCTION public.driver_fee_per_delivery() RETURNS numeric
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT 2::numeric $$;
CREATE OR REPLACE FUNCTION public.settlement_deadline_days() RETURNS integer
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT 7 $$;

CREATE TABLE IF NOT EXISTS public.driver_settlements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  week_start   date NOT NULL,
  deliveries   integer NOT NULL,
  amount       numeric(10,2) NOT NULL,
  receipt_url  text NOT NULL,
  status       text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'rejected')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (driver_id, week_start)
);
ALTER TABLE public.driver_settlements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS driver_settlements_select ON public.driver_settlements;
CREATE POLICY driver_settlements_select ON public.driver_settlements FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

-- Semanas recientes (lunes a domingo) con las entregas como independiente y su fee.
CREATE OR REPLACE FUNCTION public.driver_weekly_summary(p_weeks integer DEFAULT 6)
RETURNS TABLE (week_start date, deliveries integer, fee_amount numeric, deadline date, status text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH cur AS (
    SELECT date_trunc('week', now() AT TIME ZONE 'America/Mexico_City')::date AS w
  ),
  weeks AS (
    SELECT (cur.w - (g * 7))::date AS ws FROM cur, generate_series(0, greatest(p_weeks, 1) - 1) AS g
  ),
  d AS (
    SELECT date_trunc('week', o.delivered_at AT TIME ZONE 'America/Mexico_City')::date AS ws, count(*)::int AS n
    FROM public.orders o
    WHERE o.driver_id = auth.uid() AND o.status = 'delivered' AND o.driver_type = 'independent'
      AND o.delivered_at IS NOT NULL
    GROUP BY 1
  )
  SELECT weeks.ws,
         coalesce(d.n, 0),
         coalesce(d.n, 0) * public.driver_fee_per_delivery(),
         weeks.ws + 7 + public.settlement_deadline_days(),
         coalesce(s.status, CASE WHEN weeks.ws = (SELECT w FROM cur) THEN 'open' ELSE 'due' END)
  FROM weeks
  LEFT JOIN d ON d.ws = weeks.ws
  LEFT JOIN public.driver_settlements s ON s.driver_id = auth.uid() AND s.week_start = weeks.ws
  ORDER BY weeks.ws DESC
$$;
REVOKE ALL ON FUNCTION public.driver_weekly_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_weekly_summary(integer) TO authenticated;

-- Sube el comprobante de una semana ya terminada; monto y entregas los calcula la base.
CREATE OR REPLACE FUNCTION public.submit_settlement(p_week_start date, p_receipt_url text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
  existing text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede subir un comprobante';
  END IF;
  IF p_receipt_url IS NULL OR btrim(p_receipt_url) = '' THEN
    RAISE EXCEPTION 'Falta el comprobante';
  END IF;
  IF p_week_start <> date_trunc('week', p_week_start)::date THEN
    RAISE EXCEPTION 'La semana debe empezar en lunes';
  END IF;
  IF p_week_start + 7 > (now() AT TIME ZONE 'America/Mexico_City')::date THEN
    RAISE EXCEPTION 'La semana aún no termina';
  END IF;

  SELECT status INTO existing FROM public.driver_settlements
  WHERE driver_id = auth.uid() AND week_start = p_week_start;
  IF existing IN ('pending_review', 'approved') THEN
    RAISE EXCEPTION 'Esa semana ya tiene un comprobante en revisión o aprobado';
  END IF;

  SELECT count(*)::int INTO n
  FROM public.orders o
  WHERE o.driver_id = auth.uid() AND o.status = 'delivered' AND o.driver_type = 'independent'
    AND date_trunc('week', o.delivered_at AT TIME ZONE 'America/Mexico_City')::date = p_week_start;

  INSERT INTO public.driver_settlements (driver_id, week_start, deliveries, amount, receipt_url)
  VALUES (auth.uid(), p_week_start, n, n * public.driver_fee_per_delivery(), p_receipt_url)
  ON CONFLICT (driver_id, week_start) DO UPDATE
    SET deliveries = EXCLUDED.deliveries, amount = EXCLUDED.amount,
        receipt_url = EXCLUDED.receipt_url, status = 'pending_review', created_at = now();
END $$;
REVOKE ALL ON FUNCTION public.submit_settlement(date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_settlement(date, text) TO authenticated;

-- =========================================================================================
-- 8. PIN de entrega
-- =========================================================================================
-- Cada pedido nace con un PIN de 4 digitos que solo ve su cliente (order_pins). Mientras
-- app-client no lo muestre, delivery_pin_required() devuelve false y se entrega sin PIN;
-- ponerlo en true lo exige. La entrega siempre pasa por confirm_delivery.
CREATE OR REPLACE FUNCTION public.delivery_pin_required() RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT false $$;
GRANT EXECUTE ON FUNCTION public.delivery_pin_required() TO authenticated;

CREATE TABLE IF NOT EXISTS public.order_pins (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  pin      text NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);
ALTER TABLE public.order_pins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_pins_client_select ON public.order_pins;
CREATE POLICY order_pins_client_select ON public.order_pins FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_pins.order_id AND o.client_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.orders_create_pin() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  INSERT INTO public.order_pins (order_id, pin)
  VALUES (NEW.id, lpad(floor(random() * 10000)::int::text, 4, '0'))
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_create_pin() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_create_pin ON public.orders;
CREATE TRIGGER orders_create_pin AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_create_pin();

-- true = entregado; false = PIN incorrecto (no es excepcion: revertiria el conteo de intentos).
CREATE OR REPLACE FUNCTION public.confirm_delivery(p_order_id uuid, p_pin text DEFAULT NULL) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  expected record;
BEGIN
  SELECT status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'in_transit' THEN
    RAISE EXCEPTION 'El pedido no está en camino';
  END IF;

  IF public.delivery_pin_required() THEN
    SELECT pin, attempts INTO expected FROM public.order_pins WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este pedido no tiene PIN: pide ayuda al negocio';
    END IF;
    IF expected.attempts >= 5 THEN
      RAISE EXCEPTION 'Demasiados intentos: pide ayuda al negocio';
    END IF;
    IF p_pin IS DISTINCT FROM expected.pin THEN
      UPDATE public.order_pins SET attempts = attempts + 1 WHERE order_id = p_order_id;
      RETURN false;
    END IF;
  END IF;

  PERFORM set_config('coco.delivery_confirm', 'on', true);
  UPDATE public.orders SET status = 'delivered' WHERE id = p_order_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.confirm_delivery(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_delivery(uuid, text) TO authenticated;

-- El cliente consulta su PIN.
CREATE OR REPLACE FUNCTION public.my_order_pin(p_order_id uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT p.pin FROM public.order_pins p JOIN public.orders o ON o.id = p.order_id
  WHERE p.order_id = p_order_id AND o.client_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.my_order_pin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_order_pin(uuid) TO authenticated;

-- Guardia: entregar solo por confirm_delivery.
CREATE OR REPLACE FUNCTION public.orders_guard_update() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente, los montos ni el vencimiento del pedido';
  END IF;

  IF NEW.cancelled_by = 'system' AND OLD.cancelled_by IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'La cancelacion automatica solo la realiza el sistema';
  END IF;

  owns := public.is_business_owner(OLD.business_id);

  IF owns THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'El negocio no puede cambiar el estado de pago';
    END IF;

    IF NEW.status = OLD.status THEN
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        RAISE EXCEPTION 'El repartidor solo se cambia al asignar o liberar el pedido';
      END IF;
    ELSIF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= now() THEN
        RAISE EXCEPTION 'El pedido expiro: ya no se puede aceptar';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'assigned' AND NEW.status = 'accepted' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSIF OLD.status IN ('pending','accepted','assigned') AND NEW.status = 'cancelled' THEN
      IF NEW.cancellation_reason IS NULL OR btrim(NEW.cancellation_reason) = '' THEN
        RAISE EXCEPTION 'Indica el motivo de la cancelacion';
      END IF;
      NEW.cancelled_by := 'business';
    ELSE
      RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;

  -- Repartidor del pedido. Asignar o cambiar de repartidor no pasa por aqui: lo hacen el dueno
  -- o accept_independent_order, donde OLD.driver_id aun no es el usuario.
  IF NOT owns AND OLD.driver_id = uid THEN
    IF OLD.status = 'assigned' AND NEW.status = 'accepted'
       AND current_setting('coco.driver_release', true) = 'on' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSE
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
         OR NEW.driver_type IS DISTINCT FROM OLD.driver_type
         OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
         OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason THEN
        RAISE EXCEPTION 'El repartidor solo puede avanzar el estado de su pedido';
      END IF;
      IF NEW.status = OLD.status THEN
        IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
          RAISE EXCEPTION 'El pago se registra al confirmar la entrega';
        END IF;
      ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
        NULL;
      ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
        IF current_setting('coco.delivery_confirm', true) IS DISTINCT FROM 'on' THEN
          RAISE EXCEPTION 'La entrega se confirma con confirm_delivery';
        END IF;
        NEW.payment_status := 'paid'; -- cobro en efectivo al entregar
      ELSE
        RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- =========================================================================================
-- 9. Calificaciones
-- =========================================================================================
CREATE TABLE IF NOT EXISTS public.order_reviews (
  order_id        uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  client_id       uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_id     uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  driver_rating   smallint CHECK (driver_rating BETWEEN 1 AND 5),
  business_rating smallint CHECK (business_rating BETWEEN 1 AND 5),
  comment         text CHECK (comment IS NULL OR char_length(comment) <= 300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (driver_rating IS NOT NULL OR business_rating IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS order_reviews_driver_idx ON public.order_reviews (driver_id);
ALTER TABLE public.order_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_reviews_select ON public.order_reviews;
CREATE POLICY order_reviews_select ON public.order_reviews FOR SELECT TO authenticated
  USING (client_id = auth.uid() OR driver_id = auth.uid() OR public.is_business_owner(business_id));

-- El cliente califica un pedido entregado, una sola vez.
CREATE OR REPLACE FUNCTION public.rate_order(
  p_order_id uuid, p_driver_rating integer, p_business_rating integer, p_comment text DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT client_id, business_id, driver_id, status INTO ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'delivered' THEN
    RAISE EXCEPTION 'Solo puedes calificar un pedido entregado';
  END IF;
  INSERT INTO public.order_reviews (order_id, client_id, business_id, driver_id, driver_rating, business_rating, comment)
  VALUES (p_order_id, ord.client_id, ord.business_id, ord.driver_id, p_driver_rating, p_business_rating,
          nullif(btrim(coalesce(p_comment, '')), ''));
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Este pedido ya fue calificado';
END $$;
REVOKE ALL ON FUNCTION public.rate_order(uuid, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_order(uuid, integer, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_rating() RETURNS TABLE (average numeric, total integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT round(avg(driver_rating)::numeric, 1), count(driver_rating)::int
  FROM public.order_reviews WHERE driver_id = auth.uid() AND driver_rating IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.driver_rating() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_rating() TO authenticated;

NOTIFY pgrst, 'reload schema';
