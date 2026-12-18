-- Catálogo de tipos de mandado y mandados por paradas.
CREATE TABLE IF NOT EXISTS public.errand_types (
  id             text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  label          text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 40),
  description    text NOT NULL DEFAULT '' CHECK (char_length(description) <= 160),
  icon           text NOT NULL DEFAULT 'bag-handle-outline',
  -- to_me: lugar → cliente · from_me: cliente → lugar · round_trip: cliente → lugar → cliente · multi: varios lugares
  route          text NOT NULL DEFAULT 'to_me' CHECK (route IN ('to_me', 'from_me', 'round_trip', 'multi')),
  allows_wait    boolean NOT NULL DEFAULT false,
  max_stops      integer NOT NULL DEFAULT 1 CHECK (max_stops BETWEEN 1 AND 6),
  min_fee        numeric(10,2) NOT NULL CHECK (min_fee BETWEEN 0 AND 10000),
  extra_stop_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (extra_stop_fee BETWEEN 0 AND 10000),
  max_minutes    integer NOT NULL DEFAULT 120 CHECK (max_minutes BETWEEN 15 AND 1440),
  position       integer NOT NULL DEFAULT 0,
  active         boolean NOT NULL DEFAULT true
);
ALTER TABLE public.errand_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS errand_types_select ON public.errand_types;
CREATE POLICY errand_types_select ON public.errand_types FOR SELECT TO authenticated USING (true);

INSERT INTO public.errand_types (id, label, description, icon, route, allows_wait, max_stops, min_fee, extra_stop_fee, max_minutes, position)
SELECT v.id, v.label, v.description, v.icon, v.route, v.allows_wait, v.max_stops,
       coalesce((SELECT s.value FROM public.platform_settings s WHERE s.key = 'errand_min_fee_' || v.id), v.min_fee),
       v.extra, v.max_minutes, v.position
FROM (VALUES
  ('simple',     'Comprar o recoger', 'Vamos a un lugar y te lo llevamos.',                 'bag-handle-outline',    'to_me',      false, 1,  25,  0,  90, 1),
  ('send',       'Llevar o enviar',   'Recogemos contigo y lo entregamos en otro lugar.',   'paper-plane-outline',   'from_me',    false, 1,  25,  0,  90, 2),
  ('with_wait',  'Trámite o fila',    'Banco, trámites o filas: el repartidor espera.',     'hourglass-outline',     'to_me',      true,  1,  50,  0, 180, 3),
  ('document',   'Documentos',        'Entrega o recolección de documentos.',               'document-text-outline', 'to_me',      false, 1,  30,  0, 120, 4),
  ('round_trip', 'Ida y vuelta',      'Pasa contigo, va a un lugar y regresa.',             'repeat-outline',        'round_trip', true,  1,  40,  0, 150, 5),
  ('multi',      'Varias paradas',    'Varios lugares en un solo viaje.',                   'git-branch-outline',    'multi',      false, 4,  40, 15, 180, 6),
  ('other',      'Otro',              'Cuéntanos qué necesitas.',                           'help-circle-outline',   'to_me',      false, 1,  25,  0, 120, 7),
  ('freight',    'Flete',             'Cargas grandes o mudanzas; pide camioneta o mayor.', 'car-outline',           'to_me',      false, 1, 150,  0, 240, 8)
) AS v(id, label, description, icon, route, allows_wait, max_stops, min_fee, extra, max_minutes, position)
ON CONFLICT (id) DO NOTHING;
-- La tarifa mínima vive ahora en el catálogo.
DELETE FROM public.platform_settings WHERE key IN
  ('errand_min_fee_simple', 'errand_min_fee_with_wait', 'errand_min_fee_document', 'errand_min_fee_freight');

CREATE OR REPLACE FUNCTION public.errand_type_label(p_type text) RETURNS text
  LANGUAGE sql STABLE SET search_path = ''
  AS $$ SELECT coalesce((SELECT label FROM public.errand_types WHERE id = p_type), 'Mandado') $$;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_errand_type_check;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_errand_type_fkey;
ALTER TABLE public.orders ADD CONSTRAINT orders_errand_type_fkey FOREIGN KEY (errand_type) REFERENCES public.errand_types(id);
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS errand_min_fee numeric(10,2),
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_at timestamptz;

CREATE TABLE IF NOT EXISTS public.errand_stops (
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  position integer NOT NULL,
  place    text NOT NULL CHECK (place IN ('client', 'place')),
  address  text NOT NULL,
  done_at  timestamptz,
  PRIMARY KEY (order_id, position)
);
ALTER TABLE public.errand_stops ENABLE ROW LEVEL SECURITY; -- solo por funciones

-- Mandados abiertos antes de este cambio: lugar → cliente.
INSERT INTO public.errand_stops (order_id, position, place, address)
SELECT o.id, v.pos, v.place, left(v.address, 300)
FROM public.orders o CROSS JOIN LATERAL (VALUES (1, 'place', o.pickup_address), (2, 'client', o.delivery_address_text)) AS v(pos, place, address)
WHERE o.kind = 'errand' AND o.status IN ('accepted', 'assigned', 'in_transit')
ON CONFLICT DO NOTHING;
UPDATE public.orders SET assigned_at = updated_at WHERE kind = 'errand' AND status IN ('assigned', 'in_transit') AND assigned_at IS NULL;

-- Repartidor nuevo = mandado sin iniciar. Solo las funciones marcan inicio.
CREATE OR REPLACE FUNCTION public.orders_errand_state() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    NEW.assigned_at := CASE WHEN NEW.driver_id IS NULL THEN NULL ELSE now() END;
    NEW.started_at := NULL;
  ELSIF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.errand_action', true), '') <> 'on'
        AND (NEW.started_at IS DISTINCT FROM OLD.started_at OR NEW.assigned_at IS DISTINCT FROM OLD.assigned_at
             OR NEW.errand_min_fee IS DISTINCT FROM OLD.errand_min_fee) THEN
    RAISE EXCEPTION 'Ese dato del mandado no se puede modificar';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_zz_errand_state ON public.orders;
CREATE TRIGGER orders_zz_errand_state BEFORE UPDATE ON public.orders FOR EACH ROW
  WHEN (NEW.kind = 'errand') EXECUTE FUNCTION public.orders_errand_state();

CREATE OR REPLACE FUNCTION public.orders_errand_stops_sync() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    UPDATE public.errand_stops SET done_at = NULL WHERE order_id = NEW.id;
  ELSIF NEW.status = 'delivered' AND OLD.status <> 'delivered' THEN
    UPDATE public.errand_stops SET done_at = now() WHERE order_id = NEW.id AND done_at IS NULL;
  ELSIF NEW.status = 'in_transit' AND OLD.status = 'assigned' THEN
    UPDATE public.errand_stops SET done_at = now() WHERE order_id = NEW.id AND done_at IS NULL
      AND position < (SELECT max(position) FROM public.errand_stops WHERE order_id = NEW.id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_errand_stops_sync ON public.orders;
CREATE TRIGGER orders_errand_stops_sync AFTER UPDATE OF status, driver_id ON public.orders FOR EACH ROW
  WHEN (NEW.kind = 'errand') EXECUTE FUNCTION public.orders_errand_stops_sync();

CREATE OR REPLACE FUNCTION public.driver_errand_start(p_order uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
  driver_name text;
BEGIN
  SELECT kind, status, driver_id, client_id, started_at INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'errand' OR o.driver_id IS DISTINCT FROM auth.uid() OR o.status <> 'assigned' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF o.started_at IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders SET started_at = now() WHERE id = p_order;
  PERFORM set_config('coco.errand_action', 'off', true);
  SELECT coalesce(name, 'Tu repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(ARRAY[o.client_id], 'Tu mandado comenzó', driver_name || ' ya va en camino.',
    jsonb_build_object('type', 'errand_started', 'orderId', p_order));
END $$;
REVOKE ALL ON FUNCTION public.driver_errand_start(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_errand_start(uuid) TO authenticated;

-- Completa la parada actual; al quedar solo la última, el mandado pasa a «en camino».
CREATE OR REPLACE FUNCTION public.driver_errand_advance(p_order uuid, p_position integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
  current_position integer;
  pending integer;
BEGIN
  SELECT kind, status, driver_id, started_at, errand_payment, subtotal, advance_collected_at INTO o
  FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'errand' OR o.driver_id IS DISTINCT FROM auth.uid() OR o.status <> 'assigned' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF o.started_at IS NULL THEN
    RAISE EXCEPTION 'Primero inicia el mandado';
  END IF;
  SELECT min(position), count(*) INTO current_position, pending
  FROM public.errand_stops WHERE order_id = p_order AND done_at IS NULL;
  IF current_position IS DISTINCT FROM p_position THEN
    RETURN; -- ya se había marcado (doble toque o reintento)
  END IF;
  IF pending < 2 THEN
    RAISE EXCEPTION 'La última parada se cierra al confirmar la entrega';
  END IF;
  IF pending = 2 AND o.errand_payment = 'driver_picks_up' AND o.subtotal > 0 AND o.advance_collected_at IS NULL THEN
    RAISE EXCEPTION 'Primero recoge el dinero con el cliente';
  END IF;
  UPDATE public.errand_stops SET done_at = now() WHERE order_id = p_order AND position = current_position;
  IF pending = 2 THEN
    UPDATE public.orders SET status = 'in_transit' WHERE id = p_order;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.driver_errand_advance(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_errand_advance(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_save_errand_type(p_id text, p_label text, p_description text, p_icon text,
  p_route text, p_allows_wait boolean, p_max_stops integer, p_min_fee numeric, p_extra_stop_fee numeric,
  p_max_minutes integer, p_position integer, p_active boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_id = 'freight' AND p_route <> 'to_me' THEN
    RAISE EXCEPTION 'El flete siempre va de un lugar a la dirección del cliente';
  END IF;
  INSERT INTO public.errand_types (id, label, description, icon, route, allows_wait, max_stops, min_fee, extra_stop_fee, max_minutes, position, active)
  VALUES (p_id, btrim(p_label), btrim(coalesce(p_description, '')), p_icon, p_route, p_allows_wait,
          CASE WHEN p_route = 'multi' THEN p_max_stops ELSE 1 END, p_min_fee, p_extra_stop_fee, p_max_minutes, p_position, p_active)
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, description = EXCLUDED.description, icon = EXCLUDED.icon,
    route = EXCLUDED.route, allows_wait = EXCLUDED.allows_wait, max_stops = EXCLUDED.max_stops, min_fee = EXCLUDED.min_fee,
    extra_stop_fee = EXCLUDED.extra_stop_fee, max_minutes = EXCLUDED.max_minutes, position = EXCLUDED.position, active = EXCLUDED.active;
  PERFORM public.admin_log('errand_type', 'setting', p_id, jsonb_build_object('min_fee', p_min_fee, 'active', p_active));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_save_errand_type(text, text, text, text, text, boolean, integer, numeric, numeric, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_save_errand_type(text, text, text, text, text, boolean, integer, numeric, numeric, integer, integer, boolean) TO authenticated;

DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text, integer, jsonb, text[]);
CREATE OR REPLACE FUNCTION public.create_errand(p_type text, p_description text, p_pickup_address text, p_pickup_location jsonb, p_delivery_address text, p_delivery_location jsonb, p_payment text, p_advance numeric, p_fee numeric, p_min_vehicle text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid, p_delivery_address_id uuid DEFAULT NULL::uuid, p_pickup_municipality text DEFAULT NULL::text, p_wait_max integer DEFAULT NULL::integer, p_freight jsonb DEFAULT NULL::jsonb, p_freight_photos text[] DEFAULT NULL::text[], p_places jsonb DEFAULT NULL::jsonb, p_return boolean DEFAULT true)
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
  t public.errand_types;
  extras integer := coalesce(jsonb_array_length(p_places), 0);
  place jsonb;
  stops text[];
  stop_places text[];
  ord record;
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
  SELECT * INTO t FROM public.errand_types WHERE id = p_type AND active;
  IF NOT FOUND THEN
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
  IF extras > t.max_stops - 1 THEN
    RAISE EXCEPTION 'Este tipo de mandado admite hasta % lugares', t.max_stops;
  END IF;
  IF t.route = 'multi' AND NOT p_return AND extras = 0 THEN
    RAISE EXCEPTION 'Agrega otro lugar o pide que el repartidor regrese contigo';
  END IF;
  min_fee := t.min_fee + t.extra_stop_fee * extras;
  IF p_fee IS NULL OR p_fee < min_fee THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%', to_char(min_fee, 'FM999990.00');
  END IF;
  IF (
    SELECT count(*) FROM public.orders
    WHERE client_id = auth.uid() AND kind = 'errand' AND status IN ('accepted', 'assigned', 'in_transit')
  ) >= public.platform_setting('errand_max_open_per_client') THEN
    RAISE EXCEPTION 'Ya tienes demasiados mandados abiertos';
  END IF;

  IF t.allows_wait AND coalesce(p_wait_max, public.platform_setting('wait_included_minutes')::int)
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
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle, request_id, errand_min_fee
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb), p_pickup_municipality,
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb), p_delivery_address_id,
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle, p_request_id, min_fee
  ) RETURNING id INTO new_id;

  -- Paradas en orden. «client» es la dirección de entrega del cliente.
  SELECT delivery_address_text, delivery_municipality_key INTO ord FROM public.orders WHERE id = new_id;
  stops := ARRAY[btrim(p_pickup_address)];
  stop_places := ARRAY['place'];
  FOR place IN SELECT value FROM jsonb_array_elements(coalesce(p_places, '[]'::jsonb)) LOOP
    IF char_length(btrim(coalesce(place ->> 'address', ''))) NOT BETWEEN 3 AND 300 THEN
      RAISE EXCEPTION 'Completa la dirección de cada lugar';
    END IF;
    IF (place ->> 'municipality') IS DISTINCT FROM p_pickup_municipality
       AND (place ->> 'municipality') IS DISTINCT FROM ord.delivery_municipality_key THEN
      RAISE EXCEPTION 'Los lugares deben estar en el municipio del primer lugar o en el de tu dirección';
    END IF;
    stops := stops || btrim(place ->> 'address');
    stop_places := stop_places || 'place'::text;
  END LOOP;
  IF t.route IN ('from_me', 'round_trip') THEN
    stops := ord.delivery_address_text::text || stops;
    stop_places := 'client'::text || stop_places;
  END IF;
  IF t.route IN ('to_me', 'round_trip') OR (t.route = 'multi' AND p_return) THEN
    stops := stops || ord.delivery_address_text::text;
    stop_places := stop_places || 'client'::text;
  END IF;
  INSERT INTO public.errand_stops (order_id, position, place, address)
  SELECT new_id, i, stop_places[i], left(stops[i], 300) FROM generate_subscripts(stops, 1) AS i;

  IF t.allows_wait OR p_type = 'freight' THEN
    INSERT INTO public.errand_extras (order_id, wait_max_minutes, freight, freight_photos)
    VALUES (new_id,
      CASE WHEN t.allows_wait THEN coalesce(p_wait_max, public.platform_setting('wait_included_minutes')::int) END,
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
REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text, integer, jsonb, text[], jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text, integer, jsonb, text[], jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_counteroffer(p_order_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
  min_fee numeric;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT kind, errand_type, min_vehicle, allowed_vehicles, status, driver_id, delivery_cost, client_id, errand_min_fee INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle, ord.allowed_vehicles) THEN
    RAISE EXCEPTION 'Este mandado requiere un vehículo más grande que el que tienes en uso';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Este mandado no se te ofreció o la oferta venció';
  END IF;
  IF NOT public.driver_covers_order(auth.uid(), p_order_id) THEN
    RAISE EXCEPTION 'Este mandado está fuera de los municipios donde trabajas (%)', public.order_route_text(p_order_id);
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o ya no está disponible';
  END IF;
  min_fee := coalesce(ord.errand_min_fee, (SELECT t.min_fee FROM public.errand_types t WHERE t.id = ord.errand_type));
  IF p_amount IS NULL OR p_amount < min_fee THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%', to_char(min_fee, 'FM999990.00');
  END IF;
  IF p_amount = ord.delivery_cost THEN
    RAISE EXCEPTION 'Es la misma tarifa que propone el cliente: acepta el mandado';
  END IF;

  UPDATE public.order_counteroffers SET status = 'withdrawn'
  WHERE order_id = p_order_id AND driver_id = auth.uid() AND status = 'pending';
  INSERT INTO public.order_counteroffers (order_id, driver_id, amount, expires_at)
  VALUES (p_order_id, auth.uid(), p_amount, now() + public.errand_counter_ttl());

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Contraoferta para tu mandado',
    driver_name || ' pide $' || to_char(p_amount, 'FM999990.00') || ' (propusiste $' || to_char(ord.delivery_cost, 'FM999990.00') || ')',
    jsonb_build_object('type', 'errand_counteroffer', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.orders_push_driver_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  errand boolean := NEW.kind = 'errand';
  actor uuid := auth.uid();  -- quien ejecuta el cambio (NULL si lo hace el sistema)
  label text;
BEGIN
  IF errand THEN
    label := 'Mandado';
  ELSE
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
    IF NOT FOUND THEN
      RETURN NEW;
    END IF;
    label := biz.name;
  END IF;

  -- (e) Asignado a un repartidor propio: se avisa al repartidor salvo que se lo haya asignado él mismo
  -- («Lo entrego yo»).
  IF OLD.status = 'accepted' AND NEW.status = 'assigned' AND NEW.driver_type = 'business' THEN
    IF actor IS DISTINCT FROM NEW.driver_id THEN
      PERFORM public.send_push(
        ARRAY[NEW.driver_id], 'Pedido asignado',
        label || ' · ' || NEW.delivery_address_text,
        jsonb_build_object('type', 'order_assigned', 'orderId', NEW.id)
      );
    END IF;
  -- Se lo quitan o lo cancelan con el repartidor ya asignado.
  ELSIF OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
        AND actor IS DISTINCT FROM OLD.driver_id
        AND NEW.status IN ('accepted', 'cancelled') THEN
    PERFORM public.send_push(
      ARRAY[OLD.driver_id],
      CASE WHEN NEW.status = 'cancelled' THEN 'Pedido cancelado' ELSE 'Pedido liberado' END,
      CASE
        WHEN errand THEN 'El cliente canceló el mandado'
        WHEN NEW.status = 'cancelled' THEN label || ' canceló el pedido'
        ELSE label || ' te quitó el pedido'
      END,
      jsonb_build_object('type', 'order_unassigned', 'orderId', NEW.id)
    );
  -- (b) En camino.
  ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    IF errand THEN
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Tu mandado va en camino', 'Tu repartidor va al último punto de tu mandado',
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
    ELSE
      -- Independiente: quien salió fue el repartidor. Propio / «lo entrego yo»: el negocio.
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Tu pedido va en camino',
        CASE WHEN NEW.driver_type = 'independent'
             THEN coalesce((SELECT u.name FROM public.users u WHERE u.id = NEW.driver_id), 'Tu repartidor')
             ELSE label END
          || ' ya salió a entregar tu pedido',
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
      -- (d) El negocio, salvo quien hizo el avance.
      PERFORM public.send_push(
        array_remove(public.business_notify_targets(NEW.business_id, 'drivers'), actor),
        'Pedido en camino', 'Ya salió a entregar el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
    END IF;
  -- (c) Entregado.
  ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
    IF errand THEN
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Mandado entregado', 'Tu mandado fue entregado',
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
    ELSE
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Pedido entregado', 'Tu pedido de ' || label || ' fue entregado',
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        array_remove(public.business_notify_targets(NEW.business_id, 'drivers'), actor),
        'Pedido entregado', 'Se entregó el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

NOTIFY pgrst, 'reload schema';
