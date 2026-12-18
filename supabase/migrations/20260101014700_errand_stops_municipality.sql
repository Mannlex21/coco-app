-- Lugares extra: se compara solo el municipio. Cambio de repartidor anula la petición de cancelación.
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
    -- Solo cuenta «Estado|Municipio»: la localidad puede ser otra.
    IF coalesce(split_part(place ->> 'municipality', '|', 1) || '|' || split_part(place ->> 'municipality', '|', 2), '') NOT IN (
         split_part(p_pickup_municipality, '|', 1) || '|' || split_part(p_pickup_municipality, '|', 2),
         split_part(ord.delivery_municipality_key, '|', 1) || '|' || split_part(ord.delivery_municipality_key, '|', 2)) THEN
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
CREATE OR REPLACE FUNCTION public.orders_errand_state() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    NEW.assigned_at := CASE WHEN NEW.driver_id IS NULL THEN NULL ELSE now() END;
    NEW.started_at := NULL;
    NEW.cancel_requested_at := NULL;
  ELSIF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.errand_action', true), '') <> 'on'
        AND (NEW.started_at IS DISTINCT FROM OLD.started_at OR NEW.assigned_at IS DISTINCT FROM OLD.assigned_at
             OR NEW.errand_min_fee IS DISTINCT FROM OLD.errand_min_fee
             OR NEW.cancel_requested_at IS DISTINCT FROM OLD.cancel_requested_at) THEN
    RAISE EXCEPTION 'Ese dato del mandado no se puede modificar';
  END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
