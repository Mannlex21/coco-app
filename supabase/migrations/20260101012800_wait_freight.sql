-- Monetizacion, etapa 3: tiempo de espera cobrado y protegido, y datos y reporte de fletes.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('wait_included_minutes', 20, 'Minutos de espera incluidos en un mandado con espera'),
  ('wait_block_price',      10, 'Precio (MXN) de cada bloque de 10 minutos de espera extra'),
  ('wait_max_minutes',      60, 'Tope de minutos de espera')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.errand_extras (
  order_id          uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  wait_max_minutes  int,
  wait_requested    int,
  started_at        timestamptz,
  ended_at          timestamptz,
  arrival_photo     text,
  arrival_location  jsonb,
  charged           numeric(10,2) NOT NULL DEFAULT 0,
  warned_at         timestamptz,
  wait_reported_at  timestamptz,
  freight           jsonb,
  freight_photos    text[]
);
ALTER TABLE public.errand_extras ENABLE ROW LEVEL SECURITY; -- solo por funciones

CREATE TABLE IF NOT EXISTS public.load_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  photo_path  text NOT NULL,
  note        text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'upheld', 'dismissed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
ALTER TABLE public.load_reports ENABLE ROW LEVEL SECURITY; -- solo por funciones

DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.create_errand(p_type text, p_description text, p_pickup_address text, p_pickup_location jsonb, p_delivery_address text, p_delivery_location jsonb, p_payment text, p_advance numeric, p_fee numeric, p_min_vehicle text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid, p_delivery_address_id uuid DEFAULT NULL::uuid, p_pickup_municipality text DEFAULT NULL::text, p_wait_max integer DEFAULT NULL::integer, p_freight jsonb DEFAULT NULL::jsonb, p_freight_photos text[] DEFAULT NULL::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  new_id uuid;
  min_fee numeric;
  payment text := p_payment;
  min_vehicle text := p_min_vehicle;
  freight_id text;
  freight_rank integer;
BEGIN
  -- Reintento de la misma solicitud (p. ej. tras una red lenta): devuelve el mandado ya creado en vez de duplicarlo.
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO new_id FROM public.orders WHERE client_id = auth.uid() AND request_id = p_request_id;
    IF FOUND THEN
      RETURN new_id;
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND public.has_role(id, 'client') AND status <> 'suspended') THEN
    RAISE EXCEPTION 'Solo un cliente puede pedir un mandado';
  END IF;
  IF p_type NOT IN ('simple', 'with_wait', 'document', 'freight') THEN
    RAISE EXCEPTION 'Tipo de mandado no válido';
  END IF;
  IF p_type = 'freight' THEN
    -- El vehiculo minimo de un flete es el de menor capacidad que el administrador marco para cargas.
    SELECT id, rank INTO freight_id, freight_rank FROM public.vehicle_types
    WHERE allows_freight AND active ORDER BY rank LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Los fletes no están disponibles por ahora';
    END IF;
    min_vehicle := coalesce(min_vehicle, freight_id);
    IF public.vehicle_rank(min_vehicle) < freight_rank THEN
      RAISE EXCEPTION 'Un flete necesita un vehículo de carga';
    END IF;
  END IF;
  IF min_vehicle IS NOT NULL AND public.vehicle_rank(min_vehicle) = 0 THEN
    RAISE EXCEPTION 'Vehículo no válido';
  END IF;
  IF p_description IS NULL OR char_length(btrim(p_description)) < 3 OR char_length(p_description) > 500 THEN
    RAISE EXCEPTION 'Describe el mandado (de 3 a 500 caracteres)';
  END IF;
  IF coalesce(btrim(p_pickup_address), '') = '' OR coalesce(btrim(p_delivery_address), '') = '' THEN
    RAISE EXCEPTION 'Indica dónde se hace el mandado y dónde se entrega';
  END IF;
  IF p_pickup_municipality IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.mx_zones WHERE key = p_pickup_municipality) THEN
    RAISE EXCEPTION 'Elige el estado y el municipio donde se hace el mandado';
  END IF;
  IF p_advance IS NULL OR p_advance < 0 THEN
    RAISE EXCEPTION 'El dinero del mandado no es válido';
  END IF;
  IF p_advance > public.platform_setting('errand_max_advance') THEN
    RAISE EXCEPTION 'El dinero a adelantar no puede pasar de $%',
      to_char(public.platform_setting('errand_max_advance'), 'FM999990.00');
  END IF;
  IF p_advance = 0 THEN
    payment := 'driver_advances'; -- sin dinero de por medio no hay nada que recoger
  ELSIF payment NOT IN ('driver_advances', 'driver_picks_up') THEN
    RAISE EXCEPTION 'Elige cómo se maneja el dinero';
  END IF;
  min_fee := public.platform_setting('errand_min_fee_' || p_type);
  IF p_fee IS NULL OR p_fee < min_fee THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%', to_char(min_fee, 'FM999990.00');
  END IF;
  IF (
    SELECT count(*) FROM public.orders
    WHERE client_id = auth.uid() AND kind = 'errand' AND status IN ('accepted', 'assigned', 'in_transit')
  ) >= public.platform_setting('errand_max_open_per_client') THEN
    RAISE EXCEPTION 'Ya tienes demasiados mandados abiertos';
  END IF;

  IF p_type = 'with_wait' AND coalesce(p_wait_max, public.platform_setting('wait_included_minutes')::int)
       NOT BETWEEN public.platform_setting('wait_included_minutes')::int AND public.platform_setting('wait_max_minutes')::int THEN
    RAISE EXCEPTION 'Elige cuánto puede esperar el repartidor';
  END IF;
  IF p_type = 'freight' THEN
    IF coalesce(btrim(p_freight ->> 'items'), '') = '' OR char_length(p_freight ->> 'items') > 300
       OR coalesce((p_freight ->> 'count')::int, 0) NOT BETWEEN 1 AND 100
       OR coalesce((p_freight ->> 'floors')::int, 0) NOT BETWEEN 0 AND 20 THEN
      RAISE EXCEPTION 'Describe la carga: qué es, cuántas piezas y cuántos pisos';
    END IF;
    IF coalesce(array_length(p_freight_photos, 1), 0) NOT BETWEEN 1 AND 3
       OR EXISTS (SELECT 1 FROM unnest(p_freight_photos) f
                  WHERE p_request_id IS NULL OR f NOT LIKE 'customers/' || auth.uid()::text || '/freight/' || p_request_id::text || '/%') THEN
      RAISE EXCEPTION 'Agrega de 1 a 3 fotos de la carga';
    END IF;
  END IF;

  -- orders_scope_check valida que p_delivery_address_id sea una dirección propia con municipio y fija la ruta.
  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, pickup_municipality_key, delivery_address_text, delivery_location, address_id,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle, request_id
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb), p_pickup_municipality,
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb), p_delivery_address_id,
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle, p_request_id
  ) RETURNING id INTO new_id;

  IF p_type IN ('with_wait', 'freight') THEN
    INSERT INTO public.errand_extras (order_id, wait_max_minutes, freight, freight_photos)
    VALUES (new_id,
      CASE WHEN p_type = 'with_wait' THEN coalesce(p_wait_max, public.platform_setting('wait_included_minutes')::int) END,
      CASE WHEN p_type = 'freight' THEN jsonb_build_object(
        'items', btrim(p_freight ->> 'items'), 'count', (p_freight ->> 'count')::int,
        'floors', coalesce((p_freight ->> 'floors')::int, 0), 'helper', coalesce((p_freight ->> 'helper')::boolean, false)) END,
      CASE WHEN p_type = 'freight' THEN p_freight_photos END);
  END IF;
  PERFORM public.offer_to_independents(new_id);
  RETURN new_id;
EXCEPTION WHEN unique_violation THEN
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO new_id FROM public.orders WHERE client_id = auth.uid() AND request_id = p_request_id;
    IF FOUND THEN
      RETURN new_id;
    END IF;
  END IF;
  RAISE;
END $function$;
REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text, integer, jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text, integer, jsonb, text[]) TO authenticated;

-- Parte del mandado que pregunta: su cliente, el repartidor asignado o uno al que se le ofrecio.
CREATE OR REPLACE FUNCTION public.errand_party(p_order uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN o.client_id = auth.uid() THEN 'client'
    WHEN o.driver_id = auth.uid() THEN 'driver'
    WHEN o.driver_id IS NULL AND EXISTS (SELECT 1 FROM public.order_offers f
      WHERE f.order_id = o.id AND f.driver_id = auth.uid()) THEN 'offered'
    WHEN public.is_admin() THEN 'admin'
  END
  FROM public.orders o WHERE o.id = p_order AND o.kind = 'errand'
$$;
REVOKE ALL ON FUNCTION public.errand_party(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_party(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.errand_extras_get(p_order uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  who text := public.errand_party(p_order);
  res jsonb;
BEGIN
  IF who IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT to_jsonb(e) - 'arrival_location' - 'warned_at' || jsonb_build_object(
      'role', who, 'status', o.status,
      'included', public.platform_setting('wait_included_minutes'),
      'block_price', public.platform_setting('wait_block_price'),
      'cap', public.platform_setting('wait_max_minutes'),
      'now', now())
  INTO res
  FROM public.errand_extras e JOIN public.orders o ON o.id = e.order_id
  WHERE e.order_id = p_order;
  RETURN res;
END $$;

-- Cierra la espera y suma los bloques extra al precio del mandado.
CREATE OR REPLACE FUNCTION public.errand_wait_close(p_order uuid) RETURNS numeric
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  e record;
  extra numeric := 0;
  billable numeric;
BEGIN
  SELECT * INTO e FROM public.errand_extras WHERE order_id = p_order FOR UPDATE;
  IF NOT FOUND OR e.started_at IS NULL OR e.ended_at IS NOT NULL THEN
    RETURN 0;
  END IF;
  -- Nunca mas de lo que el cliente autorizo.
  billable := least(extract(epoch FROM now() - e.started_at) / 60, e.wait_max_minutes)
              - public.platform_setting('wait_included_minutes');
  IF billable > 0 AND e.wait_reported_at IS NULL THEN
    extra := ceil(billable / 10) * public.platform_setting('wait_block_price');
  END IF;
  UPDATE public.errand_extras SET ended_at = now(), charged = extra WHERE order_id = p_order;
  RETURN extra;
END $$;
REVOKE ALL ON FUNCTION public.errand_wait_close(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.errand_wait(p_order uuid, p_action text, p_minutes int DEFAULT NULL,
                                              p_photo text DEFAULT NULL, p_location jsonb DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  who text := public.errand_party(p_order);
  o record;
  e record;
  extra numeric;
BEGIN
  SELECT client_id, driver_id, status INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  SELECT * INTO e FROM public.errand_extras WHERE order_id = p_order FOR UPDATE;
  IF who IS NULL OR e.wait_max_minutes IS NULL THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;

  IF p_action = 'report' THEN
    IF who <> 'client' OR e.started_at IS NULL OR e.wait_reported_at IS NOT NULL OR e.started_at < now() - interval '24 hours' THEN
      RAISE EXCEPTION 'Ya no puedes reportar esta espera';
    END IF;
    UPDATE public.errand_extras SET wait_reported_at = now() WHERE order_id = p_order;
    -- Si aun no se entrega, el cargo se quita; ya entregado (y cobrado) lo resuelve el administrador.
    IF e.charged > 0 AND o.status IN ('assigned', 'in_transit') THEN
      PERFORM set_config('coco.errand_action', 'on', true);
      UPDATE public.orders SET delivery_cost = delivery_cost - e.charged, total = total - e.charged WHERE id = p_order;
      PERFORM set_config('coco.errand_action', 'off', true);
      UPDATE public.errand_extras SET charged = 0 WHERE order_id = p_order;
    END IF;
    RETURN;
  END IF;

  IF o.status NOT IN ('assigned', 'in_transit') OR e.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'La espera ya no está activa';
  END IF;

  IF p_action = 'start' AND who = 'driver' AND e.started_at IS NULL THEN
    IF p_photo IS NULL OR char_length(p_photo) > 500
       OR p_photo NOT LIKE 'drivers/' || auth.uid()::text || '/wait/' || p_order::text || '/%' THEN
      RAISE EXCEPTION 'Sube la foto de tu llegada';
    END IF;
    UPDATE public.errand_extras SET started_at = now(), arrival_photo = p_photo, arrival_location = p_location
    WHERE order_id = p_order;
    PERFORM public.send_push(ARRAY[o.client_id], 'Tu repartidor está esperando',
      'Incluye ' || public.platform_setting('wait_included_minutes')::int || ' minutos. Puedes terminar la espera cuando quieras.',
      jsonb_build_object('type', 'errand_wait', 'orderId', p_order));
  ELSIF p_action = 'request' AND who = 'driver' AND e.started_at IS NOT NULL
        AND p_minutes > e.wait_max_minutes AND p_minutes <= public.platform_setting('wait_max_minutes') THEN
    UPDATE public.errand_extras SET wait_requested = p_minutes WHERE order_id = p_order;
    PERFORM public.send_push(ARRAY[o.client_id], '¿Autorizas más espera?',
      'Tu repartidor pide esperar hasta ' || p_minutes || ' minutos. Si no respondes, no se cobra de más.',
      jsonb_build_object('type', 'errand_wait', 'orderId', p_order));
  ELSIF p_action = 'approve' AND who = 'client' AND e.wait_requested IS NOT NULL THEN
    UPDATE public.errand_extras SET wait_max_minutes = wait_requested, wait_requested = NULL WHERE order_id = p_order;
    PERFORM public.send_push(ARRAY[o.driver_id], 'Espera autorizada', 'El cliente autorizó más tiempo.',
      jsonb_build_object('type', 'errand_wait', 'orderId', p_order));
  ELSIF p_action = 'end' AND who IN ('client', 'driver') AND e.started_at IS NOT NULL THEN
    extra := public.errand_wait_close(p_order);
    IF extra > 0 THEN
      PERFORM set_config('coco.errand_action', 'on', true);
      UPDATE public.orders SET delivery_cost = delivery_cost + extra, total = total + extra WHERE id = p_order;
      PERFORM set_config('coco.errand_action', 'off', true);
    END IF;
    PERFORM public.send_push(ARRAY[CASE WHEN who = 'client' THEN o.driver_id ELSE o.client_id END], 'Espera terminada',
      CASE WHEN extra > 0 THEN 'Se suman $' || to_char(extra, 'FM999990.00') || ' por tiempo extra.' ELSE 'Sin cargo extra.' END,
      jsonb_build_object('type', 'errand_wait', 'orderId', p_order));
  ELSE
    RAISE EXCEPTION 'No se puede hacer eso con la espera';
  END IF;
END $$;

-- Si se entrega sin terminar la espera, se cierra ahi. Corre antes de la comision (orders_zz_errand_fee).
CREATE OR REPLACE FUNCTION public.orders_wait_close() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  extra numeric := public.errand_wait_close(NEW.id);
BEGIN
  NEW.delivery_cost := NEW.delivery_cost + extra;
  NEW.total := NEW.total + extra;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_wait_close ON public.orders;
CREATE TRIGGER orders_wait_close BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'delivered' AND NEW.kind = 'errand')
  EXECUTE FUNCTION public.orders_wait_close();

-- Si el mandado cambia de repartidor antes de cerrar la espera, el reloj empieza de cero.
CREATE OR REPLACE FUNCTION public.orders_wait_reset() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.errand_extras SET started_at = NULL, arrival_photo = NULL, arrival_location = NULL,
    wait_requested = NULL, warned_at = NULL
  WHERE order_id = NEW.id AND ended_at IS NULL;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_wait_reset ON public.orders;
CREATE TRIGGER orders_wait_reset AFTER UPDATE OF driver_id ON public.orders FOR EACH ROW
  WHEN (OLD.driver_id IS DISTINCT FROM NEW.driver_id AND NEW.kind = 'errand')
  EXECUTE FUNCTION public.orders_wait_reset();

-- Aviso al cliente cuando faltan 5 minutos del tiempo incluido.
CREATE OR REPLACE FUNCTION public.errand_wait_warn() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    UPDATE public.errand_extras e SET warned_at = now()
    FROM public.orders o
    WHERE o.id = e.order_id AND e.started_at IS NOT NULL AND e.ended_at IS NULL AND e.warned_at IS NULL
      AND o.status IN ('assigned', 'in_transit')
      AND e.started_at <= now() - make_interval(mins => public.platform_setting('wait_included_minutes')::int - 5)
    RETURNING e.order_id, o.client_id
  LOOP
    PERFORM public.send_push(ARRAY[r.client_id], 'Se acaba la espera incluida',
      'En 5 minutos empieza a cobrarse el tiempo extra.',
      jsonb_build_object('type', 'errand_wait', 'orderId', r.order_id));
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.errand_wait_warn() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('errand-wait-warn', '* * * * *', 'select public.errand_wait_warn()');

-- ---------- Carga que no coincide ----------
CREATE OR REPLACE FUNCTION public.driver_report_load(p_order uuid, p_photo text, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
BEGIN
  SELECT client_id, driver_id, status, errand_type, advance_collected_at INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.driver_id IS DISTINCT FROM auth.uid() OR o.errand_type IS DISTINCT FROM 'freight'
     OR o.status <> 'assigned' OR o.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'Solo puedes reportar la carga antes de recogerla';
  END IF;
  IF p_photo IS NULL OR char_length(p_photo) > 500
     OR p_photo NOT LIKE 'drivers/' || auth.uid()::text || '/wait/' || p_order::text || '/%' THEN
    RAISE EXCEPTION 'Sube una foto de la carga';
  END IF;
  IF char_length(btrim(coalesce(p_note, ''))) < 5 THEN
    RAISE EXCEPTION 'Explica qué no coincide';
  END IF;
  INSERT INTO public.load_reports (order_id, driver_id, photo_path, note)
  VALUES (p_order, auth.uid(), p_photo, left(btrim(p_note), 300));
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'driver',
    cancellation_reason = 'La carga no coincide con lo descrito' WHERE id = p_order;
  PERFORM set_config('coco.errand_action', 'off', true);
  PERFORM public.send_push(ARRAY[o.client_id], 'Flete cancelado',
    'El repartidor reportó que la carga no coincide con lo que describiste. Lo vamos a revisar.',
    jsonb_build_object('type', 'order_released', 'orderId', p_order));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_driver_reports()
  RETURNS TABLE (id uuid, kind text, order_id uuid, driver_name text, client_name text, note text, photo text, happened_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, 'load'::text, r.order_id, d.name::text, o.client_name::text, r.note, r.photo_path, r.created_at
  FROM public.load_reports r JOIN public.orders o ON o.id = r.order_id JOIN public.users d ON d.id = r.driver_id
  WHERE r.status = 'pending'
  UNION ALL
  SELECT e.order_id, 'wait'::text, e.order_id, d.name::text, o.client_name::text,
         'El cliente reportó la espera', e.arrival_photo, e.wait_reported_at
  FROM public.errand_extras e JOIN public.orders o ON o.id = e.order_id JOIN public.users d ON d.id = o.driver_id
  WHERE e.wait_reported_at > now() - interval '30 days'
  ORDER BY 8 DESC LIMIT 100;
END $$;

-- Reporte de carga rechazado: el repartidor paga la comision del flete.
CREATE OR REPLACE FUNCTION public.app_admin_review_load(p_id uuid, p_uphold boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
  fee numeric;
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.load_reports SET status = CASE WHEN p_uphold THEN 'upheld' ELSE 'dismissed' END, reviewed_at = now()
  WHERE id = p_id AND status = 'pending' RETURNING * INTO r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya revisado';
  END IF;
  IF NOT p_uphold THEN
    SELECT public.fee_after_offers(round(o.delivery_cost * public.platform_setting('fee_errand_percent') / 100, 2), NULL, r.driver_id)
    INTO fee FROM public.orders o WHERE o.id = r.order_id;
    IF fee > 0 THEN
      INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
      VALUES (r.driver_id, r.order_id, 'charge', fee, 'Reporte de carga no procedente');
    END IF;
  END IF;
  PERFORM public.admin_log(CASE WHEN p_uphold THEN 'load_upheld' ELSE 'load_dismissed' END, 'order', r.order_id::text, '{}'::jsonb);
END $$;

-- ---------- Fotos ----------
-- customers/<cliente>/freight/<solicitud>/…  y  drivers/<repartidor>/wait/<pedido>/…
CREATE OR REPLACE FUNCTION public.private_media_kind(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'deposits' THEN 'deposit'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'refunds' THEN 'refund'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'reports' THEN 'report'
    WHEN split_part(p_name, '/', 1) IN ('merchants', 'drivers') AND split_part(p_name, '/', 3) = 'fees' THEN 'fee'
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'freight' THEN 'freight'
    WHEN split_part(p_name, '/', 1) = 'drivers' AND split_part(p_name, '/', 3) = 'wait' THEN 'wait'
  END
  WHERE split_part(p_name, '/', 4) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(p_name, '/', 5) <> ''
$$;
CREATE OR REPLACE FUNCTION public.can_read_private_media(p_name text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  k text := public.private_media_kind(p_name);
  ord record;
BEGIN
  IF auth.uid() IS NULL OR k IS NULL THEN
    RETURN false;
  END IF;
  IF public.is_admin() THEN
    RETURN true;
  END IF;
  IF k = 'fee' THEN
    RETURN split_part(p_name, '/', 2) = auth.uid()::text
      OR EXISTS (SELECT 1 FROM public.businesses b
                 WHERE b.id::text = split_part(p_name, '/', 2) AND b."ownerId" = auth.uid());
  END IF;
  IF k = 'freight' THEN
    -- La carpeta es la solicitud del cliente; la ven el y los repartidores que pueden tomar el flete.
    RETURN split_part(p_name, '/', 2) = auth.uid()::text OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.request_id = split_part(p_name, '/', 4)::uuid
        AND o.client_id::text = split_part(p_name, '/', 2) AND public.errand_party(o.id) IS NOT NULL);
  END IF;
  IF k = 'wait' THEN
    RETURN split_part(p_name, '/', 2) = auth.uid()::text
      OR public.errand_party(split_part(p_name, '/', 4)::uuid) = 'client';
  END IF;
  SELECT client_id, business_id INTO ord FROM public.orders WHERE id = split_part(p_name, '/', 4)::uuid;
  IF NOT FOUND THEN
    -- Archivo recien subido cuyo pedido no existe: solo su dueño.
    RETURN public.can_write_media(p_name);
  END IF;
  IF k = 'deposit' THEN
    RETURN split_part(p_name, '/', 2) = ord.client_id::text
       AND (ord.client_id = auth.uid() OR public.is_business_member(ord.business_id));
  END IF;
  IF split_part(p_name, '/', 2) <> ord.business_id::text THEN
    RETURN false;
  END IF;
  IF k = 'refund' THEN
    RETURN ord.client_id = auth.uid() OR public.is_business_member(ord.business_id);
  END IF;
  RETURN public.is_business_member(ord.business_id); -- report
END $$;

REVOKE ALL ON FUNCTION public.errand_extras_get(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.errand_wait(uuid, text, int, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.driver_report_load(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_driver_reports() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_review_load(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_extras_get(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.errand_wait(uuid, text, int, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.driver_report_load(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_driver_reports() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_review_load(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
