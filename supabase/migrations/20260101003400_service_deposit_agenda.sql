-- Citas: apartado (costo minimo si el cliente no asiste), datos bancarios, inasistencia y horarios libres.
--
--   * El dueno fija businesses.deposit_amount. Cada cita lo copia en orders.deposit_amount; el
--     cliente lo paga por transferencia aparte y el dueno confirma que lo recibio
--     (business_set_deposit_paid). Si el cliente no asiste, el dueno lo marca
--     (business_mark_no_show) y conserva el apartado. Una inasistencia es un pedido cancelado
--     con orders.no_show = true.
--   * Los datos bancarios viven en business_payment_info: solo los ve el dueno y los clientes
--     que tienen o tuvieron un pedido con ese negocio.
--   * service_free_slots(negocio, dia) da las horas libres de un dia segun horario, duracion
--     de la cita y cupo; lo usan los selectores de fecha.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(10,2) NOT NULL DEFAULT 0
    CONSTRAINT businesses_deposit_amount_check CHECK (deposit_amount >= 0);
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(10,2) NOT NULL DEFAULT 0
    CONSTRAINT orders_deposit_amount_check CHECK (deposit_amount >= 0),
  ADD COLUMN IF NOT EXISTS deposit_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS no_show boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_deposit_service_check CHECK (fulfillment = 'service' OR (deposit_amount = 0 AND deposit_paid_at IS NULL)),
  ADD CONSTRAINT orders_no_show_check CHECK (NOT no_show OR (fulfillment = 'service' AND status = 'cancelled'));

CREATE TABLE IF NOT EXISTS public.business_payment_info (
  business_id    uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  bank_name      text CHECK (char_length(bank_name) <= 60),
  account_holder text CHECK (char_length(account_holder) <= 100),
  clabe          text CHECK (clabe ~ '^[0-9]{18}$'),
  notes          text CHECK (char_length(notes) <= 200),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.business_payment_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_info_owner ON public.business_payment_info;
CREATE POLICY payment_info_owner ON public.business_payment_info FOR ALL TO authenticated
  USING (public.is_business_owner(business_id))
  WITH CHECK (public.is_business_owner(business_id));

DROP POLICY IF EXISTS payment_info_client ON public.business_payment_info;
CREATE POLICY payment_info_client ON public.business_payment_info FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.business_id = business_payment_info.business_id AND o.client_id = auth.uid()
  ));

-- Horas libres de un dia (en la zona del negocio), para el selector de fecha de la cita.
CREATE OR REPLACE FUNCTION public.service_free_slots(p_business uuid, p_day date) RETURNS SETOF timestamptz
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  b record;
  e jsonb;
  step interval;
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
      close_t := time '24:00';  -- cruza la medianoche: aqui solo cuenta hasta el fin del dia
    END IF;
    slot := (p_day + open_t) AT TIME ZONE b.timezone;
    WHILE slot + step <= (p_day + close_t) AT TIME ZONE b.timezone LOOP
      IF slot > now() + interval '30 minutes' AND slot <= now() + interval '60 days'
         AND public.service_slot_free(p_business, slot, NULL) THEN
        RETURN NEXT slot;
      END IF;
      slot := slot + step;
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.service_free_slots(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_free_slots(uuid, date) TO authenticated;

-- El dueno confirma (o desconfirma) que recibio el apartado por transferencia.
CREATE OR REPLACE FUNCTION public.business_set_deposit_paid(p_order_id uuid, p_paid boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, status, fulfillment, deposit_amount INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por confirmar';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  IF p_paid THEN
    PERFORM public.send_push(
      ARRAY[ord.client_id],
      'Apartado recibido',
      'El negocio confirmó tu apartado de $' || to_char(ord.deposit_amount, 'FM999990.00'),
      jsonb_build_object('type', 'deposit_received', 'orderId', p_order_id)
    );
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.business_set_deposit_paid(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_set_deposit_paid(uuid, boolean) TO authenticated;

-- El cliente no llego a su cita confirmada (solo cuando ya paso la hora).
CREATE OR REPLACE FUNCTION public.business_mark_no_show(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, status, fulfillment, scheduled_for INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se marca la inasistencia de una cita confirmada';
  END IF;
  IF ord.scheduled_for > now() THEN
    RAISE EXCEPTION 'La cita aún no ha llegado';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'business', no_show = true,
      cancellation_reason = 'El cliente no asistió a su cita'
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.business_mark_no_show(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_mark_no_show(uuid) TO authenticated;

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
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone, deposit_amount INTO biz FROM public.businesses WHERE id = NEW.business_id;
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
     OR NEW.no_show IS DISTINCT FROM OLD.no_show THEN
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


NOTIFY pgrst, 'reload schema';
