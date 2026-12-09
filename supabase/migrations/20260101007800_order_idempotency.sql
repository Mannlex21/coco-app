-- BUG-34 (seguro): pedidos, citas y mandados idempotentes.
--
-- Con el tiempo máximo de red (20 s) una petición puede cortarse en el teléfono aunque el servidor
-- ya la haya procesado; al tocar "Reintentar" se crearía un segundo pedido. Ahora la app genera un
-- identificador por solicitud (`request_id`) y lo reutiliza en los reintentos: la base devuelve el
-- pedido ya creado en lugar de duplicarlo.
--
--  * orders.request_id + índice único (client_id, request_id) cuando no es nulo.
--  * book_service y create_errand reciben `p_request_id` (opcional: las apps viejas siguen funcionando).
--  * El pedido de envío/recoger se inserta directo desde la app: la restricción única rechaza el duplicado
--    y la app recupera el pedido existente.
--
-- Reversible: quitar el índice y la columna, y recrear las dos funciones sin `p_request_id`.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS orders_client_request_uidx
  ON public.orders (client_id, request_id) WHERE request_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.book_service(uuid, jsonb, timestamp with time zone, text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text);

CREATE OR REPLACE FUNCTION public.book_service(p_business uuid, p_items jsonb, p_scheduled_for timestamp with time zone, p_place text, p_address text, p_location jsonb, p_notes text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  subtotal numeric := 0;
  minutes integer := 0;
  estimate boolean := false;
  oid uuid;
  it record;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  -- Reintento de la misma solicitud (p. ej. tras una red lenta): devuelve la cita ya creada en vez de duplicarla.
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO oid FROM public.orders WHERE client_id = uid AND request_id = p_request_id;
    IF FOUND THEN
      RETURN oid;
    END IF;
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Elige al menos un servicio';
  END IF;

  FOR it IN
    SELECT (x->>'product_id')::uuid AS product_id, greatest((x->>'quantity')::integer, 1) AS quantity
    FROM jsonb_array_elements(p_items) x
  LOOP
    PERFORM 1 FROM public.products p
    WHERE p.id = it.product_id AND p.business_id = p_business AND p.is_available
      AND (p.sold_out_until IS NULL OR p.sold_out_until <= now());
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Uno de los servicios ya no está disponible';
    END IF;
  END LOOP;

  SELECT sum(p.price * i.quantity),
         sum(coalesce(p.duration_minutes, b.service_slot_minutes) * i.quantity),
         bool_or(p.price_type = 'estimated')
  INTO subtotal, minutes, estimate
  FROM (SELECT (x->>'product_id')::uuid AS product_id, greatest((x->>'quantity')::integer, 1) AS quantity
        FROM jsonb_array_elements(p_items) x) i
  JOIN public.products p ON p.id = i.product_id
  JOIN public.businesses b ON b.id = p.business_id;
  IF minutes > 1440 THEN
    RAISE EXCEPTION 'La cita sería demasiado larga';
  END IF;

  -- El trigger orders_check_business valida modo, fecha, horario, cupo y apartado.
  INSERT INTO public.orders (
    business_id, client_id, delivery_address_text, delivery_location, subtotal, delivery_cost,
    platform_fee, total, status, fulfillment, scheduled_for, service_place, notes,
    duration_minutes, total_is_estimate, request_id
  ) VALUES (
    p_business, uid, coalesce(nullif(btrim(p_address), ''), '-'), coalesce(p_location, '{"lat":0,"lng":0}'::jsonb),
    subtotal, 0, 0, subtotal, 'pending', 'service', p_scheduled_for, p_place, nullif(btrim(p_notes), ''),
    minutes, estimate, p_request_id
  ) RETURNING id INTO oid;

  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, selected_modifiers, product_name)
  SELECT oid, p.id, i.quantity, p.price, '[]'::jsonb, p.name
  FROM (SELECT (x->>'product_id')::uuid AS product_id, greatest((x->>'quantity')::integer, 1) AS quantity
        FROM jsonb_array_elements(p_items) x) i
  JOIN public.products p ON p.id = i.product_id;
  RETURN oid;
EXCEPTION WHEN unique_violation THEN
  -- Dos intentos de la misma solicitud al mismo tiempo: gana el primero y el otro recibe su cita.
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO oid FROM public.orders WHERE client_id = uid AND request_id = p_request_id;
    IF FOUND THEN
      RETURN oid;
    END IF;
  END IF;
  RAISE;
END $function$;

CREATE OR REPLACE FUNCTION public.create_errand(p_type text, p_description text, p_pickup_address text, p_pickup_location jsonb, p_delivery_address text, p_delivery_location jsonb, p_payment text, p_advance numeric, p_fee numeric, p_min_vehicle text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid)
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

  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, delivery_address_text, delivery_location,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle, request_id
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb),
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb),
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle, p_request_id
  ) RETURNING id INTO new_id;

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

REVOKE ALL ON FUNCTION public.book_service(uuid, jsonb, timestamp with time zone, text, text, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_service(uuid, jsonb, timestamp with time zone, text, text, jsonb, text, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid) TO authenticated, service_role;
