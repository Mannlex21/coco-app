-- Servicios con duracion y precio aproximado, apartado con tiempo limite y reserva de citas.
--
--   * products: kind ('product' | 'service'), price_type ('fixed' | 'estimated': el precio es
--     aproximado y el negocio fija el final al terminar) y duration_minutes (tiempo maximo de
--     ejecucion; obligatorio en servicios).
--   * Una cita dura la suma de sus servicios (orders.duration_minutes): la agenda ya no usa una
--     franja fija, solo se traslapan citas que de verdad se empalman (service_slot_free con
--     duracion). service_slot_minutes pasa a ser cada cuanto se ofrecen horarios.
--   * Una cita con apartado sin pagar solo retiene el horario businesses.deposit_hold_minutes:
--     pasado ese tiempo expire_unpaid_deposits la cancela y el horario queda libre. Mientras
--     tanto no cuenta para la disponibilidad.
--   * Las citas se crean con book_service (precio y duracion salen de los productos, no del
--     cliente); insertar una cita directo queda bloqueado.
--   * business_complete_service cierra la cita; si el precio era aproximado fija el monto final.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'product'
    CONSTRAINT products_kind_check CHECK (kind IN ('product', 'service')),
  ADD COLUMN IF NOT EXISTS price_type text NOT NULL DEFAULT 'fixed'
    CONSTRAINT products_price_type_check CHECK (price_type IN ('fixed', 'estimated')),
  ADD COLUMN IF NOT EXISTS duration_minutes integer
    CONSTRAINT products_duration_check CHECK (duration_minutes BETWEEN 5 AND 1440);
ALTER TABLE public.products
  ADD CONSTRAINT products_service_duration_check CHECK (kind <> 'service' OR duration_minutes IS NOT NULL);

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS deposit_hold_minutes integer NOT NULL DEFAULT 60
    CONSTRAINT businesses_deposit_hold_check CHECK (deposit_hold_minutes BETWEEN 15 AND 2880);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS duration_minutes integer
    CONSTRAINT orders_duration_check CHECK (duration_minutes BETWEEN 5 AND 1440),
  ADD COLUMN IF NOT EXISTS deposit_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS total_is_estimate boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_service_only_check CHECK (
    fulfillment = 'service' OR (duration_minutes IS NULL AND deposit_due_at IS NULL AND NOT total_is_estimate));

-- Los pedidos del cliente ya no pueden ser citas directas: se crean con book_service.
DROP POLICY IF EXISTS "Clientes pueden crear sus propias ordenes" ON public.orders;
CREATE POLICY "Clientes pueden crear sus propias ordenes" ON public.orders FOR INSERT TO public
  WITH CHECK (auth.uid() = client_id AND kind = 'business' AND fulfillment <> 'service');

-- Disponibilidad con duracion (NULL = la franja base del negocio).
DROP FUNCTION IF EXISTS public.service_slot_free(uuid, timestamptz, uuid);
CREATE OR REPLACE FUNCTION public.service_slot_free(
  p_business uuid, p_at timestamptz, p_exclude uuid DEFAULT NULL, p_duration integer DEFAULT NULL
) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT (
    SELECT count(*) FROM public.orders o
    WHERE o.business_id = p_business AND o.fulfillment = 'service'
      AND o.status IN ('pending', 'accepted')
      AND (p_exclude IS NULL OR o.id <> p_exclude)
      -- Una cita con apartado sin pagar y vencido ya no retiene el horario.
      AND (o.deposit_amount = 0 OR o.deposit_paid_at IS NOT NULL OR o.deposit_due_at IS NULL OR o.deposit_due_at > now())
      AND o.scheduled_for < p_at + make_interval(mins => coalesce(p_duration, b.service_slot_minutes))
      AND o.scheduled_for + make_interval(mins => coalesce(o.duration_minutes, b.service_slot_minutes)) > p_at
  ) < b.service_capacity
  FROM public.businesses b WHERE b.id = p_business
$$;
REVOKE ALL ON FUNCTION public.service_slot_free(uuid, timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_slot_free(uuid, timestamptz, uuid, integer) TO authenticated;

-- Horas libres de un dia para una cita de p_duration minutos (cada service_slot_minutes).
DROP FUNCTION IF EXISTS public.service_free_slots(uuid, date);
CREATE OR REPLACE FUNCTION public.service_free_slots(p_business uuid, p_day date, p_duration integer DEFAULT NULL)
  RETURNS SETOF timestamptz
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  b record;
  e jsonb;
  step interval;
  dur interval;
  slot timestamptz;
  open_t time;
  close_t time;
  dow integer := extract(dow FROM p_day)::integer;
BEGIN
  SELECT timezone, service_slot_minutes, fulfillment_modes, coalesce("openingHours", '[]'::jsonb) AS hours
  INTO b FROM public.businesses
  WHERE id = p_business AND status NOT IN ('suspended', 'inactive');
  IF NOT FOUND OR NOT 'service' = ANY (b.fulfillment_modes) THEN
    RETURN;
  END IF;
  step := make_interval(mins => b.service_slot_minutes);
  dur := make_interval(mins => coalesce(p_duration, b.service_slot_minutes));

  FOR e IN
    SELECT value FROM jsonb_array_elements(
      CASE WHEN jsonb_array_length(b.hours) = 0
        THEN jsonb_build_array(jsonb_build_object('day', dow, 'open', '08:00', 'close', '20:00', 'isClosed', false))
        ELSE b.hours END)
    WHERE (value->>'day')::integer = dow AND NOT (value->>'isClosed')::boolean
  LOOP
    open_t := (e->>'open')::time;
    close_t := (e->>'close')::time;
    IF close_t <= open_t THEN
      close_t := time '24:00';
    END IF;
    slot := (p_day + open_t) AT TIME ZONE b.timezone;
    WHILE slot + dur <= (p_day + close_t) AT TIME ZONE b.timezone LOOP
      IF slot > now() + interval '30 minutes' AND slot <= now() + interval '60 days'
         AND public.service_slot_free(p_business, slot, NULL, p_duration) THEN
        RETURN NEXT slot;
      END IF;
      slot := slot + step;
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.service_free_slots(uuid, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_free_slots(uuid, date, integer) TO authenticated;

-- Agenda una cita: precio y duracion salen de los servicios elegidos.
--   p_items: [{"product_id": "...", "quantity": 1}, ...]
CREATE OR REPLACE FUNCTION public.book_service(
  p_business uuid, p_items jsonb, p_scheduled_for timestamptz, p_place text,
  p_address text, p_location jsonb, p_notes text DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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
    duration_minutes, total_is_estimate
  ) VALUES (
    p_business, uid, coalesce(nullif(btrim(p_address), ''), '-'), coalesce(p_location, '{"lat":0,"lng":0}'::jsonb),
    subtotal, 0, 0, subtotal, 'pending', 'service', p_scheduled_for, p_place, nullif(btrim(p_notes), ''),
    minutes, estimate
  ) RETURNING id INTO oid;

  INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, selected_modifiers, product_name)
  SELECT oid, p.id, i.quantity, p.price, '[]'::jsonb, p.name
  FROM (SELECT (x->>'product_id')::uuid AS product_id, greatest((x->>'quantity')::integer, 1) AS quantity
        FROM jsonb_array_elements(p_items) x) i
  JOIN public.products p ON p.id = i.product_id;
  RETURN oid;
END $$;
REVOKE ALL ON FUNCTION public.book_service(uuid, jsonb, timestamptz, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_service(uuid, jsonb, timestamptz, text, text, jsonb, text) TO authenticated;

-- Cierra una cita realizada. Si el precio era aproximado, el negocio fija el monto final.
CREATE OR REPLACE FUNCTION public.business_complete_service(p_order_id uuid, p_final_amount numeric DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, status, fulfillment, total_is_estimate INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se cierra una cita confirmada';
  END IF;
  IF ord.total_is_estimate AND (p_final_amount IS NULL OR p_final_amount < 0) THEN
    RAISE EXCEPTION 'Indica el monto final del servicio';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'delivered', payment_status = 'paid', delivered_at = now(),
      subtotal = CASE WHEN total_is_estimate THEN p_final_amount ELSE subtotal END,
      total = CASE WHEN total_is_estimate THEN p_final_amount ELSE total END
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.business_complete_service(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_complete_service(uuid, numeric) TO authenticated;

-- Libera las citas cuyo apartado no se pago a tiempo.
CREATE OR REPLACE FUNCTION public.expire_unpaid_deposits() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  WITH released AS (
    UPDATE public.orders
    SET status = 'cancelled', cancelled_by = 'system',
        cancellation_reason = 'No se recibió el apartado a tiempo'
    WHERE fulfillment = 'service' AND status IN ('pending', 'accepted')
      AND deposit_amount > 0 AND deposit_paid_at IS NULL AND deposit_due_at <= now()
    RETURNING id
  )
  SELECT count(*) INTO n FROM released;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expire_unpaid_deposits() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('expire-unpaid-deposits', '* * * * *', $$SELECT public.expire_unpaid_deposits()$$);

CREATE OR REPLACE FUNCTION public.orders_check_business()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder", delivery_min_vehicle, fulfillment_modes, service_places, address, location,
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone, deposit_amount, deposit_hold_minutes, service_slot_minutes INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF biz.status IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;
  IF NEW.subtotal < biz."minOrder" THEN
    RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz."minOrder", 'FM999990.00');
  END IF;
  IF NOT NEW.fulfillment = ANY (biz.fulfillment_modes) THEN
    RAISE EXCEPTION 'Este negocio no ofrece esa forma de entrega';
  END IF;
  IF NEW.fulfillment = 'delivery' THEN
    NEW.min_vehicle := biz.delivery_min_vehicle;
  ELSE
    -- Sin repartidor no hay envio.
    NEW.total := NEW.total - NEW.delivery_cost;
    NEW.delivery_cost := 0;
    NEW.min_vehicle := NULL;
  END IF;

  -- El apartado lo fija el negocio; el cliente no puede mandarlo.
  NEW.deposit_amount := CASE WHEN NEW.fulfillment = 'service' THEN biz.deposit_amount ELSE 0 END;
  NEW.deposit_paid_at := NULL;
  NEW.no_show := false;
  NEW.deposit_due_at := NULL;
  IF NEW.fulfillment <> 'service' THEN
    NEW.duration_minutes := NULL;
    NEW.total_is_estimate := false;
  END IF;

  IF NEW.fulfillment = 'service' THEN
    IF NEW.scheduled_for IS NULL OR NEW.scheduled_for <= now() THEN
      RAISE EXCEPTION 'Elige una fecha y hora futuras para la cita';
    END IF;
    IF NEW.scheduled_for > now() + interval '60 days' THEN
      RAISE EXCEPTION 'Solo se puede agendar con 60 días de anticipación';
    END IF;
    IF NEW.service_place IS NULL OR NOT NEW.service_place = ANY (biz.service_places) THEN
      RAISE EXCEPTION 'El negocio no atiende en ese lugar';
    END IF;
    NEW.duration_minutes := coalesce(NEW.duration_minutes, biz.service_slot_minutes);
    IF jsonb_array_length(biz.hours) > 0 AND NOT (
         public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for)
         AND public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for + make_interval(mins => NEW.duration_minutes - 1))
       ) THEN
      RAISE EXCEPTION 'El negocio no atiende a esa hora';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(NEW.business_id::text));
    IF NOT public.service_slot_free(NEW.business_id, NEW.scheduled_for, NULL, NEW.duration_minutes) THEN
      RAISE EXCEPTION 'Ese horario ya no está disponible';
    END IF;
    -- El dueno tiene hasta 12 horas (o hasta la cita) para confirmar.
    NEW.expires_at := least(now() + interval '12 hours', NEW.scheduled_for);
    -- Sin apartado pagado a tiempo, la cita se libera (expire_unpaid_deposits).
    IF NEW.deposit_amount > 0 THEN
      NEW.deposit_due_at := least(now() + make_interval(mins => biz.deposit_hold_minutes), NEW.scheduled_for);
    END IF;
  END IF;

  -- Recoger en tienda o ir al negocio: la direccion es la del negocio.
  IF NEW.fulfillment = 'pickup' OR NEW.service_place = 'at_business' THEN
    -- Si el negocio aun no guardo direccion o ubicacion, se conserva lo que mando la app.
    NEW.delivery_address_text := coalesce(nullif(btrim(biz.address), ''), NEW.delivery_address_text);
    NEW.delivery_location := coalesce(biz.location, NEW.delivery_location);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- Las funciones de mandados (contraofertas, cancelar, cobrar el adelanto) activan esta marca.
  IF OLD.kind = 'errand' AND current_setting('coco.errand_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- La reprogramacion de una cita la hace business_reschedule_service.
  IF current_setting('coco.service_action', true) = 'on' THEN
    NEW.updated_at := now();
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
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.errand_type IS DISTINCT FROM OLD.errand_type
     OR NEW.errand_description IS DISTINCT FROM OLD.errand_description
     OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
     OR NEW.pickup_location IS DISTINCT FROM OLD.pickup_location
     OR NEW.errand_payment IS DISTINCT FROM OLD.errand_payment
     OR NEW.advance_collected_at IS DISTINCT FROM OLD.advance_collected_at
     OR NEW.min_vehicle IS DISTINCT FROM OLD.min_vehicle
     OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
     OR NEW.fulfillment IS DISTINCT FROM OLD.fulfillment
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for
     OR NEW.service_place IS DISTINCT FROM OLD.service_place
     OR NEW.deposit_amount IS DISTINCT FROM OLD.deposit_amount
     OR NEW.deposit_paid_at IS DISTINCT FROM OLD.deposit_paid_at
     OR NEW.no_show IS DISTINCT FROM OLD.no_show
     OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
     OR NEW.deposit_due_at IS DISTINCT FROM OLD.deposit_due_at
     OR NEW.total_is_estimate IS DISTINCT FROM OLD.total_is_estimate THEN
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
      IF OLD.fulfillment = 'service' AND OLD.scheduled_for <= now() THEN
        RAISE EXCEPTION 'La fecha de la cita ya pasó';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF OLD.fulfillment <> 'delivery' OR NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' AND OLD.fulfillment = 'pickup' THEN
      -- Recogida en tienda: la cierra el dueno y se cobra en el momento (una cita se cierra con business_complete_service).
      NEW.payment_status := 'paid';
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
        -- Mandado "paso por el dinero": no sale sin haber recogido el adelanto del cliente.
        IF OLD.kind = 'errand' AND OLD.errand_payment = 'driver_picks_up' AND OLD.subtotal > 0
           AND OLD.advance_collected_at IS NULL THEN
          RAISE EXCEPTION 'Primero recoge el dinero con el cliente';
        END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.business_reschedule_service(p_order_id uuid, p_at timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT o.id, o.business_id, o.client_id, o.status, o.fulfillment, o.duration_minutes, b.timezone, b.service_slot_minutes,
         coalesce(b."openingHours", '[]'::jsonb) AS hours
  INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se reprograma una cita confirmada';
  END IF;
  IF p_at IS NULL OR p_at <= now() OR p_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'Elige una fecha futura (máximo 60 días)';
  END IF;
  IF jsonb_array_length(ord.hours) > 0 AND NOT (
       public.within_opening_hours(ord.hours, ord.timezone, p_at)
       AND public.within_opening_hours(ord.hours, ord.timezone, p_at + make_interval(mins => coalesce(ord.duration_minutes, ord.service_slot_minutes) - 1))
     ) THEN
    RAISE EXCEPTION 'Esa hora está fuera de tu horario de atención';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
  IF NOT public.service_slot_free(ord.business_id, p_at, p_order_id, ord.duration_minutes) THEN
    RAISE EXCEPTION 'Ese horario ya está ocupado';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET scheduled_for = p_at WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Tu cita cambió de fecha',
    'Nueva fecha: ' || to_char(p_at AT TIME ZONE ord.timezone, 'DD/MM HH24:MI'),
    jsonb_build_object('type', 'order_rescheduled', 'orderId', p_order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.orders_push_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  owner_id uuid;
  tz text;
BEGIN
  -- Mandado: no hay negocio. Solo se avisa al cliente si nadie lo tomo a tiempo.
  IF NEW.kind = 'errand' THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled'
       AND NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Mandado sin repartidor',
        'Ningún repartidor tomó tu mandado a tiempo. Puedes volver a pedirlo.',
        jsonb_build_object('type', 'errand_expired', 'orderId', NEW.id)
      );
    END IF;
    RETURN NEW;
  END IF;

  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        CASE NEW.fulfillment WHEN 'service' THEN 'Nueva solicitud de cita' WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
        coalesce(NEW.client_name, 'Un cliente') || CASE WHEN NEW.scheduled_for IS NOT NULL THEN ' · ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI') ELSE '' END || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  ELSIF NEW.status = 'accepted' AND OLD.status = 'pending' AND NEW.fulfillment <> 'delivery' THEN
    PERFORM public.send_push(
      ARRAY[NEW.client_id],
      CASE NEW.fulfillment WHEN 'service' THEN 'Cita confirmada' ELSE 'Pedido confirmado' END,
      CASE WHEN NEW.scheduled_for IS NOT NULL
        THEN 'Te esperan el ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI')
        ELSE 'El negocio está preparando tu pedido' END,
      jsonb_build_object('type', 'order_confirmed', 'orderId', NEW.id)
    );
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF NEW.cancelled_by = 'business' AND NEW.fulfillment <> 'delivery' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE NEW.fulfillment WHEN 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El negocio canceló tu pedido'),
        jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' AND NEW.fulfillment = 'service' AND NEW.deposit_amount > 0
          AND NEW.deposit_paid_at IS NULL THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Cita liberada',
        'No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Cita liberada por falta de apartado',
        coalesce(NEW.client_name, 'El cliente') || ' no pagó su apartado y el horario quedó libre',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;


NOTIFY pgrst, 'reload schema';
