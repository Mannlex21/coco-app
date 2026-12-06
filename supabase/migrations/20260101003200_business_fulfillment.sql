-- Tipos de negocio: tiendas, comida y servicios. Cada negocio dice que ofrece:
--   delivery : lo lleva un repartidor (flujo de siempre)
--   pickup   : el cliente recoge en el negocio, sin repartidor ni envio
--   service  : cita agendada (fecha y hora); la atiende el propio dueno, sin repartidor.
--              La cita es en el negocio (at_business) o en casa del cliente (at_client).
-- Un servicio se agenda con scheduled_for, dentro del horario del negocio y con cupo por franja
-- (service_slot_minutes de duracion, service_capacity citas simultaneas). Estados: pending
-- (solicitada) -> accepted (confirmada) -> delivered (realizada), o cancelled.
-- Los pedidos pickup/service nunca se ofrecen a repartidores ni se autoasignan.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS fulfillment_modes text[] NOT NULL DEFAULT ARRAY['delivery'],
  ADD COLUMN IF NOT EXISTS service_places text[] NOT NULL DEFAULT ARRAY['at_business'],
  ADD COLUMN IF NOT EXISTS service_slot_minutes integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS service_capacity integer NOT NULL DEFAULT 1;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_fulfillment_modes_check CHECK (
    cardinality(fulfillment_modes) > 0 AND fulfillment_modes <@ ARRAY['delivery', 'pickup', 'service']),
  ADD CONSTRAINT businesses_service_places_check CHECK (
    service_places <@ ARRAY['at_business', 'at_client']
    AND (NOT 'service' = ANY (fulfillment_modes) OR cardinality(service_places) > 0)),
  ADD CONSTRAINT businesses_service_slot_check CHECK (service_slot_minutes BETWEEN 15 AND 480),
  ADD CONSTRAINT businesses_service_capacity_check CHECK (service_capacity BETWEEN 1 AND 50),
  ADD CONSTRAINT businesses_category_check CHECK (
    category IN ('food', 'grocery', 'pharmacy', 'bakery', 'retail', 'services', 'other'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS fulfillment text NOT NULL DEFAULT 'delivery',
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS service_place text;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_fulfillment_check CHECK (fulfillment IN ('delivery', 'pickup', 'service')),
  ADD CONSTRAINT orders_service_place_check CHECK (service_place IN ('at_business', 'at_client')),
  ADD CONSTRAINT orders_service_fields_check CHECK (
    (fulfillment = 'service' AND scheduled_for IS NOT NULL AND service_place IS NOT NULL)
    OR (fulfillment <> 'service' AND scheduled_for IS NULL AND service_place IS NULL)),
  ADD CONSTRAINT orders_errand_delivery_check CHECK (kind <> 'errand' OR fulfillment = 'delivery');
CREATE INDEX IF NOT EXISTS orders_service_agenda_idx
  ON public.orders (business_id, scheduled_for) WHERE fulfillment = 'service';

-- Hay cupo en esa franja? (excluye un pedido al reprogramarlo). Tambien sirve a la app del cliente.
CREATE OR REPLACE FUNCTION public.service_slot_free(p_business uuid, p_at timestamptz, p_exclude uuid DEFAULT NULL)
  RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT (
    SELECT count(*) FROM public.orders o
    WHERE o.business_id = p_business AND o.fulfillment = 'service'
      AND o.status IN ('pending', 'accepted')
      AND (p_exclude IS NULL OR o.id <> p_exclude)
      AND o.scheduled_for > p_at - make_interval(mins => b.service_slot_minutes)
      AND o.scheduled_for < p_at + make_interval(mins => b.service_slot_minutes)
  ) < b.service_capacity
  FROM public.businesses b WHERE b.id = p_business
$$;
REVOKE ALL ON FUNCTION public.service_slot_free(uuid, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_slot_free(uuid, timestamptz, uuid) TO authenticated;

-- El dueno cambia la fecha de una cita ya confirmada; se avisa al cliente.
CREATE OR REPLACE FUNCTION public.business_reschedule_service(p_order_id uuid, p_at timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT o.id, o.business_id, o.client_id, o.status, o.fulfillment, b.timezone,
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
  IF jsonb_array_length(ord.hours) > 0 AND NOT public.within_opening_hours(ord.hours, ord.timezone, p_at) THEN
    RAISE EXCEPTION 'Esa hora está fuera de tu horario de atención';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
  IF NOT public.service_slot_free(ord.business_id, p_at, p_order_id) THEN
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
REVOKE ALL ON FUNCTION public.business_reschedule_service(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_reschedule_service(uuid, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.offer_open_orders_to_driver(p_driver_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, p_driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery'
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle)
      AND (
        -- Un mandado se le ofrece a todo independiente en linea mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        OR b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.expires_at, b.name AS business_name INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- La oferta de un pedido de negocio dura offer_ttl(); la de un mandado, lo que este abierto.
  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Envío $' || to_char(ord.delivery_cost, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;

CREATE OR REPLACE FUNCTION public.orders_auto_assign() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  chosen uuid;
  offered integer := 0;
BEGIN
  IF NEW.fulfillment <> 'delivery' THEN
    RETURN NEW; -- recoger en tienda o servicio: no hay repartidor
  END IF;
  SELECT "ownerId", "autoAssignDrivers", "autoAssignIndependents" INTO biz
  FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND OR NOT (biz."autoAssignDrivers" OR biz."autoAssignIndependents") THEN
    RETURN NEW;
  END IF;

  IF biz."autoAssignDrivers" THEN
    chosen := public.pick_auto_driver(NEW.business_id);
    IF chosen IS NOT NULL THEN
      UPDATE public.orders
      SET status = 'assigned', driver_id = chosen, driver_type = 'business'
      WHERE id = NEW.id AND status = 'accepted';
      RETURN NEW;
    END IF;
  END IF;

  IF biz."autoAssignIndependents" THEN
    offered := public.offer_to_independents(NEW.id);
  END IF;

  IF offered = 0 THEN
    PERFORM public.send_push(
      ARRAY[biz."ownerId"],
      'Sin repartidor disponible',
      'El pedido quedó visible para repartidores independientes',
      jsonb_build_object('type', 'no_driver', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;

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
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone INTO biz FROM public.businesses WHERE id = NEW.business_id;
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
    IF jsonb_array_length(biz.hours) > 0 AND NOT public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for) THEN
      RAISE EXCEPTION 'El negocio no atiende a esa hora';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(NEW.business_id::text));
    IF NOT public.service_slot_free(NEW.business_id, NEW.scheduled_for, NULL) THEN
      RAISE EXCEPTION 'Ese horario ya no está disponible';
    END IF;
    -- El dueno tiene hasta 12 horas (o hasta la cita) para confirmar.
    NEW.expires_at := least(now() + interval '12 hours', NEW.scheduled_for);
  END IF;

  -- Recoger en tienda o ir al negocio: la direccion es la del negocio.
  IF NEW.fulfillment = 'pickup' OR NEW.service_place = 'at_business' THEN
    NEW.delivery_address_text := biz.address;
    NEW.delivery_location := biz.location;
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
     OR NEW.service_place IS DISTINCT FROM OLD.service_place THEN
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
    ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' AND OLD.fulfillment <> 'delivery' THEN
      -- Recogida en tienda o servicio: lo cierra el dueno y se cobra en el momento.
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
