-- Vehiculos permitidos para las entregas de un negocio: en vez de un minimo (delivery_min_vehicle) el dueno elige
-- uno, varios o todos los tipos de vehiculo (NULL = todos, tambien los que el admin agregue despues).
--   * businesses.delivery_vehicles text[]  (reemplaza delivery_min_vehicle; se migra a los tipos de rango >= al minimo)
--   * orders.allowed_vehicles text[]       (copia al crear el pedido; los mandados siguen usando min_vehicle)
--   * driver_vehicle_ok(driver, min, allowed): algun vehiculo ACTIVO cumple el minimo y esta en la lista.
-- Revertir: definiciones de 20260101010900/11000 y recrear delivery_min_vehicle.

ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS delivery_vehicles text[];
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS allowed_vehicles text[];

UPDATE public.businesses b SET delivery_vehicles = (
  SELECT array_agg(v.id ORDER BY v.rank) FROM public.vehicle_types v
  WHERE v.active AND v.rank >= (SELECT m.rank FROM public.vehicle_types m WHERE m.id = b.delivery_min_vehicle)
) WHERE b.delivery_min_vehicle IS NOT NULL;

-- Normaliza: solo tipos que existen; vacio o todos los activos = NULL (todos).
CREATE OR REPLACE FUNCTION public.businesses_normalize_vehicles() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.delivery_vehicles IS NULL OR cardinality(NEW.delivery_vehicles) = 0 THEN
    NEW.delivery_vehicles := NULL;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.delivery_vehicles) t WHERE NOT EXISTS (SELECT 1 FROM public.vehicle_types v WHERE v.id = t)) THEN
    RAISE EXCEPTION 'Tipo de vehículo no válido';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.vehicle_types v WHERE v.active AND v.id <> ALL (NEW.delivery_vehicles)
  ) THEN
    NEW.delivery_vehicles := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS businesses_normalize_vehicles ON public.businesses;
CREATE TRIGGER businesses_normalize_vehicles BEFORE INSERT OR UPDATE OF delivery_vehicles ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_normalize_vehicles();

CREATE OR REPLACE FUNCTION public.driver_vehicle_ok(p_driver_id uuid, p_min text, p_allowed text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT (p_min IS NULL AND p_allowed IS NULL) OR EXISTS (
    SELECT 1 FROM public.driver_vehicles v
    WHERE v.driver_id = p_driver_id AND v.is_active
      AND (p_min IS NULL OR public.vehicle_rank(v.type) >= public.vehicle_rank(p_min))
      AND (p_allowed IS NULL OR v.type = ANY (p_allowed))
  )
$$;
REVOKE ALL ON FUNCTION public.driver_vehicle_ok(uuid, text, text[]) FROM PUBLIC, anon, authenticated;

-- Al asignarse un pedido se guarda el vehiculo activo mas pequeno que lo pueda llevar.
CREATE OR REPLACE FUNCTION public.orders_set_vehicle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS NULL THEN
    NEW.vehicle_id := NULL;
  ELSIF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    SELECT v.id INTO NEW.vehicle_id
    FROM public.driver_vehicles v
    WHERE v.driver_id = NEW.driver_id AND v.is_active
      AND (NEW.min_vehicle IS NULL OR public.vehicle_rank(v.type) >= public.vehicle_rank(NEW.min_vehicle))
      AND (NEW.allowed_vehicles IS NULL OR v.type = ANY (NEW.allowed_vehicles))
    ORDER BY public.vehicle_rank(v.type), v.created_at
    LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_vehicle() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT o.business_id, o.kind, o.min_vehicle, o.allowed_vehicles, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.owner_id = auth.uid() THEN
    RAISE EXCEPTION 'No puedes tomar como independiente un pedido de tu propio negocio: asígnalo a un repartidor del negocio';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle, ord.allowed_vehicles) THEN
    RAISE EXCEPTION 'Este pedido requiere un vehículo más grande que el que tienes en uso';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF NOT public.driver_covers_order(auth.uid(), p_order_id) THEN
    RAISE EXCEPTION 'Este pedido está fuera de los municipios donde trabajas (%)', public.order_route_text(p_order_id);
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
    public.business_notify_targets(ord.business_id, 'drivers', ord.notify_id),
    CASE WHEN ord.kind = 'errand' THEN 'Tu mandado fue tomado' ELSE 'Repartidor asignado' END,
    driver_name || ' tomó ' || CASE WHEN ord.kind = 'errand' THEN 'tu mandado' ELSE 'el pedido' END,
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.client_respond_counteroffer(p_counteroffer_id uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  c public.order_counteroffers;
  ord record;
BEGIN
  SELECT * INTO c FROM public.order_counteroffers WHERE id = p_counteroffer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  SELECT client_id, status, driver_id, subtotal, min_vehicle, allowed_vehicles INTO ord FROM public.orders WHERE id = c.order_id FOR UPDATE;
  IF ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  IF c.status <> 'pending' OR c.expires_at <= now() THEN
    RAISE EXCEPTION 'La contraoferta ya no está vigente';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.order_counteroffers SET status = 'rejected' WHERE id = c.id;
    PERFORM public.send_push(
      ARRAY[c.driver_id], 'Contraoferta rechazada',
      'El cliente no aceptó tu tarifa de $' || to_char(c.amount, 'FM999990.00'),
      jsonb_build_object('type', 'counteroffer_rejected', 'orderId', c.order_id)
    );
    RETURN;
  END IF;

  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o cancelado';
  END IF;
  IF c.driver_id NOT IN (SELECT public.available_independents())
     OR NOT public.driver_vehicle_ok(c.driver_id, ord.min_vehicle, ord.allowed_vehicles) THEN
    UPDATE public.order_counteroffers SET status = 'expired' WHERE id = c.id;
    RAISE EXCEPTION 'Ese repartidor ya no está disponible';
  END IF;

  -- Primero la contraoferta, para que el trigger no la marque como vencida.
  UPDATE public.order_counteroffers SET status = 'accepted' WHERE id = c.id;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'assigned', driver_id = c.driver_id, driver_type = 'independent',
      delivery_cost = c.amount, total = subtotal + c.amount
  WHERE id = c.order_id;
  PERFORM set_config('coco.errand_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[c.driver_id], 'Contraoferta aceptada',
    'Tu tarifa de $' || to_char(c.amount, 'FM999990.00') || ' fue aceptada',
    jsonb_build_object('type', 'order_assigned', 'orderId', c.order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.driver_counteroffer(p_order_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT kind, errand_type, min_vehicle, allowed_vehicles, status, driver_id, delivery_cost, client_id INTO ord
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
  IF p_amount IS NULL OR p_amount < public.platform_setting('errand_min_fee_' || ord.errand_type) THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%',
      to_char(public.platform_setting('errand_min_fee_' || ord.errand_type), 'FM999990.00');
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
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle, o.allowed_vehicles)
      AND p_driver_id IS DISTINCT FROM b."ownerId"
      AND public.driver_covers_order(p_driver_id, o.id)
      AND (
        -- Un mandado se le ofrece a todo independiente en linea (que lo cubra) mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        -- Un pedido solo mientras dure la busqueda que el negocio inicio.
        OR o.offer_until > now()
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
  SELECT o.kind, o.errand_type, o.min_vehicle, o.allowed_vehicles, o.delivery_cost, o.driver_fee, o.expires_at, b.name AS business_name,
         b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle, ord.allowed_vehicles)
      AND d IS DISTINCT FROM ord.owner_id
      AND public.driver_covers_order(d, p_order_id)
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
      ELSE ord.business_name || ' · Tu parte $' || to_char(ord.driver_fee, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;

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
    AND public.driver_vehicle_ok(bd.driver_id, NULL, b.delivery_vehicles)
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.orders_check_business()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder", delivery_vehicles, fulfillment_modes, service_places, address, location,
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone, deposit_amount, deposit_required, deposit_hold_minutes, service_slot_minutes INTO biz FROM public.businesses WHERE id = NEW.business_id;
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
    NEW.min_vehicle := NULL;
    NEW.allowed_vehicles := NULL;
    NEW.allowed_vehicles := biz.delivery_vehicles;
  ELSE
    -- Sin repartidor no hay envio.
    NEW.total := NEW.total - NEW.delivery_cost;
    NEW.delivery_cost := 0;
    NEW.min_vehicle := NULL;
    NEW.allowed_vehicles := NULL;
  END IF;

  -- El apartado lo fija el negocio (o lo omite si no lo pide) y nunca supera el subtotal; el cliente no puede mandarlo.
  NEW.deposit_amount := CASE WHEN NEW.fulfillment = 'service' AND biz.deposit_required
    THEN least(biz.deposit_amount, NEW.subtotal) ELSE 0 END;
  NEW.deposit_paid_at := NULL;
  NEW.no_show := false;
  NEW.deposit_due_at := NULL;
  IF NEW.fulfillment <> 'service' THEN
    NEW.duration_minutes := NULL;
    NEW.total_is_estimate := false;
  END IF;

  IF NEW.fulfillment = 'service' THEN
    IF biz.deposit_required AND biz.deposit_amount < public.platform_setting('service_min_deposit') THEN
      RAISE EXCEPTION 'Este negocio aún no puede recibir citas';
    END IF;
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
  -- order_items_resync_total recalcula subtotal, envio y total al agregar los articulos del pedido.
  IF current_setting('coco.order_items_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- business_release_delivery_pin libera el PIN de un pedido: es lo unico que cambia.
  IF current_setting('coco.pin_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- business_report_transit_problem libera o cancela un pedido en camino cuando el repartidor no entrega.
  IF current_setting('coco.transit_resolve', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.deposit_refund IS DISTINCT FROM OLD.deposit_refund
     OR NEW.deposit_refund_due_at IS DISTINCT FROM OLD.deposit_refund_due_at
     OR NEW.deposit_refunded_at IS DISTINCT FROM OLD.deposit_refunded_at
     OR NEW.refund_evidence_url IS DISTINCT FROM OLD.refund_evidence_url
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
     OR NEW.allowed_vehicles IS DISTINCT FROM OLD.allowed_vehicles
     OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
     OR NEW.fulfillment IS DISTINCT FROM OLD.fulfillment
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for
     OR NEW.service_place IS DISTINCT FROM OLD.service_place
     OR NEW.deposit_amount IS DISTINCT FROM OLD.deposit_amount
     OR NEW.deposit_paid_at IS DISTINCT FROM OLD.deposit_paid_at
     OR NEW.no_show IS DISTINCT FROM OLD.no_show
     OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
     OR NEW.deposit_due_at IS DISTINCT FROM OLD.deposit_due_at
     OR NEW.total_is_estimate IS DISTINCT FROM OLD.total_is_estimate
     OR NEW.pin_required IS DISTINCT FROM OLD.pin_required
     OR NEW.pin_released_at IS DISTINCT FROM OLD.pin_released_at
     OR NEW.proposed_for IS DISTINCT FROM OLD.proposed_for
     OR NEW.proposal_note IS DISTINCT FROM OLD.proposal_note
     OR NEW.proposal_expires_at IS DISTINCT FROM OLD.proposal_expires_at
     OR NEW.deposit_reported_at IS DISTINCT FROM OLD.deposit_reported_at THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente, los montos ni el vencimiento del pedido';
  END IF;
  IF NEW.cancelled_by = 'system' AND OLD.cancelled_by IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'La cancelacion automatica solo la realiza el sistema';
  END IF;
  -- Un dueño que ademas es el repartidor asignado (repartidor propio de su negocio) avanza el
  -- pedido como repartidor: en camino y entregado. Cancelar o liberar el pedido sigue siendo del dueño.
  owns := public.is_business_member(OLD.business_id)
    AND NOT (OLD.driver_id = uid
             AND ((OLD.status = 'assigned' AND NEW.status = 'in_transit')
               OR (OLD.status = 'in_transit' AND NEW.status = 'delivered')));
  IF owns THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'El negocio no puede cambiar el estado de pago';
    END IF;
    IF NEW.status = OLD.status THEN
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        RAISE EXCEPTION 'El repartidor solo se cambia al asignar o liberar el pedido';
      END IF;
    ELSIF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_respond') THEN
        RAISE EXCEPTION 'No tienes permiso para aceptar pedidos';
      END IF;
      IF OLD.proposed_for IS NOT NULL THEN
        RAISE EXCEPTION 'Espera la respuesta del cliente al nuevo horario que propusiste';
      END IF;
      IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= now() THEN
        RAISE EXCEPTION 'El pedido expiro: ya no se puede aceptar';
      END IF;
      IF OLD.fulfillment = 'service' AND OLD.scheduled_for <= now() THEN
        RAISE EXCEPTION 'La fecha de la cita ya pasó';
      END IF;
      -- Un negocio cerrado no acepta pedidos pendientes: debe abrir primero. Las citas no dependen de
      -- que el negocio este abierto ahora (se agendan para dias posteriores).
      IF OLD.fulfillment <> 'service'
         AND NOT coalesce((SELECT b."isOpen" FROM public.businesses b WHERE b.id = OLD.business_id), true) THEN
        RAISE EXCEPTION 'Abre tu negocio para aceptar pedidos';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_assign') THEN
        RAISE EXCEPTION 'No tienes permiso para asignar repartidores';
      END IF;
      -- El dueño puede quedarse el pedido el mismo (NEW.driver_id = uid) sin estar vinculado como repartidor.
      IF OLD.fulfillment <> 'delivery' OR NEW.driver_id IS NULL OR (
        (NEW.driver_id IS DISTINCT FROM uid OR NOT public.is_business_owner(OLD.business_id)) AND NOT EXISTS (
          SELECT 1 FROM public.business_drivers bd
          WHERE bd.business_id = OLD.business_id
            AND bd.driver_id = NEW.driver_id
            AND bd.status = 'active'
            AND NOT bd.paused
        )
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio o está en pausa';
      END IF;
      -- L-69: fuera de su horario con el negocio no se le asigna (el dueño que se lo queda el mismo, si).
      IF (NEW.driver_id IS DISTINCT FROM uid OR NOT public.is_business_owner(OLD.business_id)) AND NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd JOIN public.businesses b ON b.id = bd.business_id
        WHERE bd.business_id = OLD.business_id AND bd.driver_id = NEW.driver_id
          AND public.is_on_shift(bd.schedule, b.timezone)
      ) THEN
        RAISE EXCEPTION 'El repartidor está fuera de su horario con tu negocio';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' AND OLD.fulfillment = 'pickup' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_advance') THEN
        RAISE EXCEPTION 'No tienes permiso para cerrar pedidos';
      END IF;
      -- Recogida en tienda: la cierra el dueno y se cobra en el momento (una cita se cierra con business_complete_service).
      NEW.payment_status := 'paid';
    ELSIF OLD.status = 'assigned' AND NEW.status = 'accepted' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_assign') THEN
        RAISE EXCEPTION 'No tienes permiso para liberar pedidos';
      END IF;
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSIF OLD.status IN ('pending','accepted','assigned') AND NEW.status = 'cancelled' THEN
      IF NOT (public.has_business_permission(OLD.business_id, 'orders_cancel')
              OR (OLD.status = 'pending' AND public.has_business_permission(OLD.business_id, 'orders_respond'))) THEN
        RAISE EXCEPTION 'No tienes permiso para cancelar pedidos';
      END IF;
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

DROP FUNCTION IF EXISTS public.driver_offers(uuid);

CREATE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, business_id uuid, created_at timestamp with time zone, updated_at timestamp with time zone, subtotal numeric, delivery_cost numeric, total numeric, business_name text, business_address text, business_phone text, business_logo_url text, business_location jsonb, delivery_distance_km numeric, offer_expires_at timestamp with time zone, items jsonb, kind text, errand_type text, errand_description text, errand_payment text, my_counteroffer numeric, min_vehicle text, allowed_vehicles text[], driver_fee numeric, free_shipping boolean, delivery_area text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         coalesce(b.name, 'Mandado'), coalesce(b.address, public.zone_label(o.pickup_municipality_key), ''), coalesce(b.phone, ''), b."logoUrl", b.location,
         CASE WHEN o.kind = 'errand'
           THEN public.geo_distance_km(o.pickup_location, o.delivery_location)
           ELSE public.geo_distance_km(b.location, o.delivery_location) END,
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
         ), '[]'::jsonb),
         o.kind, o.errand_type, o.errand_description, o.errand_payment,
         (SELECT c.amount FROM public.order_counteroffers c
           WHERE c.order_id = o.id AND c.driver_id = auth.uid() AND c.status = 'pending' AND c.expires_at > now()),
         o.min_vehicle,
         o.allowed_vehicles,
         o.driver_fee, o.free_shipping,
         coalesce(nullif(concat_ws(', ',
                    nullif(ua.address_parts->>'locality', ''),
                    CASE WHEN ua.address_parts->>'zone' IS DISTINCT FROM ua.address_parts->>'locality'
                         THEN nullif(ua.address_parts->>'zone', '') END,
                    nullif(ua.address_parts->>'municipality', ''),
                    nullif(ua.address_parts->>'state', '')), ''),
                  public.zone_label(o.delivery_municipality_key), '')
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.user_addresses ua ON ua.id = o.address_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    -- L-70: en turno con su negocio no toma ofertas (accept_independent_order lo rechaza): se retiran al instante.
    AND NOT public.driver_on_shift(auth.uid())
    AND public.driver_vehicle_ok(auth.uid(), o.min_vehicle, o.allowed_vehicles)
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$function$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

ALTER TABLE public.businesses DROP COLUMN delivery_min_vehicle;
