-- Citas: el negocio propone otro horario (el cliente acepta o rechaza), el cliente avisa "ya deposité"
-- y el apartado se devuelve cuando la cita se cae por una propuesta sin respuesta o rechazada.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS proposed_for timestamptz,
  ADD COLUMN IF NOT EXISTS proposal_note text,
  ADD COLUMN IF NOT EXISTS proposal_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS deposit_reported_at timestamptz;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_proposal_note_len_check CHECK (proposal_note IS NULL OR char_length(proposal_note) <= 200),
  ADD CONSTRAINT orders_proposal_pair_check CHECK ((proposed_for IS NULL) = (proposal_expires_at IS NULL));

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('service_proposal_hours', 24, 'Horas que tiene el cliente para aceptar un nuevo horario propuesto por el negocio (nunca pasa de la hora original de la cita)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.app_admin_set_setting(p_key text, p_value numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  old_value numeric;
  lo numeric := 0;
  hi numeric := 100000;
  whole boolean := false;
BEGIN
  PERFORM public.assert_admin();

  CASE p_key
    WHEN 'fee_order_percent', 'service_cancel_fee_percent', 'service_commission_percent' THEN
      hi := 100;
    WHEN 'coco_sponsor_enabled', 'delivery_free_requires_fee_cover' THEN
      hi := 1; whole := true;
    WHEN 'driver_max_vehicles' THEN
      lo := 1; hi := 10; whole := true;
    WHEN 'errand_max_open_per_client' THEN
      lo := 1; hi := 20; whole := true;
    WHEN 'errand_open_minutes' THEN
      lo := 5; hi := 1440; whole := true;
    WHEN 'service_unconfirmed_days' THEN
      lo := 1; hi := 90; whole := true;
    WHEN 'service_unconfirmed_limit' THEN
      lo := 1; hi := 20; whole := true;
    WHEN 'service_refund_max_days' THEN
      hi := 30; whole := true;
    WHEN 'service_refund_report_hours' THEN
      lo := 1; hi := 720; whole := true;
    WHEN 'service_cancel_grace_minutes' THEN
      hi := 10080; whole := true;
    WHEN 'service_proposal_hours' THEN
      lo := 1; hi := 168; whole := true;
    WHEN 'delivery_included_km' THEN
      hi := 100;
    WHEN 'offer_ttl_seconds' THEN
      lo := 30; hi := 600; whole := true;
    WHEN 'order_max_quantity_per_item' THEN
      lo := 1; hi := 999; whole := true;
    ELSE
      NULL;
  END CASE;
  IF p_value IS NULL OR p_value < lo OR p_value > hi OR (whole AND p_value <> trunc(p_value)) THEN
    RAISE EXCEPTION '%', format('El valor debe estar entre %s y %s%s', lo, hi, CASE WHEN whole THEN ' (entero)' ELSE '' END);
  END IF;

  SELECT value INTO old_value FROM public.platform_settings WHERE key = p_key;
  PERFORM public.admin_set_setting(p_key, p_value);
  PERFORM public.admin_log('setting', 'setting', p_key, jsonb_build_object('from', old_value, 'to', p_value));
END $function$
;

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
  owns := public.is_business_owner(OLD.business_id)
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
      -- El dueño puede quedarse el pedido el mismo (NEW.driver_id = uid) sin estar vinculado como repartidor.
      IF OLD.fulfillment <> 'delivery' OR NEW.driver_id IS NULL OR (
        NEW.driver_id IS DISTINCT FROM uid AND NOT EXISTS (
          SELECT 1 FROM public.business_drivers bd
          WHERE bd.business_id = OLD.business_id
            AND bd.driver_id = NEW.driver_id
            AND bd.status = 'active'
            AND NOT bd.paused
        )
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio o está en pausa';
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
END $function$
;

CREATE OR REPLACE FUNCTION public.expire_pending_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled',
      cancelled_by = 'system',
      cancellation_reason = 'El negocio no respondió a tiempo',
      updated_at = now()
  WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= now()
    -- Con una propuesta de nuevo horario en espera el plazo corre por expire_reschedule_proposals.
    AND proposed_for IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$
;

CREATE OR REPLACE FUNCTION public.expire_unpaid_deposits()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  n integer;
BEGIN
  WITH released AS (
    UPDATE public.orders
    SET status = 'cancelled', cancelled_by = 'system',
        cancellation_reason = 'No se recibió el apartado a tiempo'
    WHERE fulfillment = 'service' AND status IN ('pending', 'accepted')
      AND deposit_amount > 0 AND deposit_paid_at IS NULL AND deposit_due_at <= now()
      -- Si el cliente avisó que ya depositó, el negocio debe confirmarlo o rechazarlo: no se libera sola.
      AND deposit_reported_at IS NULL
    RETURNING id
  )
  SELECT count(*) INTO n FROM released;
  RETURN n;
END $function$
;

CREATE OR REPLACE FUNCTION public.orders_service_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  fee numeric := 0;
  refund text;
  owner_id uuid;
BEGIN
  IF OLD.platform_fee > 0 THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'delivered' OR (NEW.status = 'cancelled' AND NEW.no_show) THEN
    IF NEW.deposit_paid_at IS NOT NULL THEN
      fee := public.service_commission(NEW.deposit_amount);
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'client' THEN
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      IF public.service_deposit_refundable(NEW.business_id, NEW.scheduled_for) THEN
        refund := 'pending';
      ELSIF NEW.deposit_paid_at IS NOT NULL THEN
        -- Cancelo tarde: el negocio conserva el apartado y la plataforma su comision.
        refund := 'forfeited';
        fee := public.service_commission(NEW.deposit_amount);
      END IF;
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'system' THEN
    -- La cita se cayo sin culpa del cliente (propuesta sin respuesta o rechazada, negocio sin responder):
    -- si ya deposito, el negocio devuelve el apartado completo y no hay comision.
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      refund := 'pending';
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'business' THEN
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      refund := 'pending';
    END IF;
    IF NEW.accepted_at IS NOT NULL
       AND now() > NEW.accepted_at + make_interval(mins => public.platform_setting('service_cancel_grace_minutes')::int) THEN
      fee := round(public.service_commission(NEW.deposit_amount) * least(public.platform_setting('service_cancel_fee_percent'), 100) / 100, 2);
    END IF;
  END IF;

  IF refund IS NOT NULL THEN
    NEW.deposit_refund := refund;
    IF refund = 'pending' THEN
      NEW.deposit_refund_due_at := now() + make_interval(hours => public.platform_setting('service_refund_report_hours')::int);
      SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = NEW.business_id;
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Devuelve un apartado',
        'Transfiere $' || to_char(NEW.deposit_amount, 'FM999999990.00') || ' a ' || coalesce(NEW.client_name, 'tu cliente')
          || ' y sube el comprobante antes de ' || to_char(NEW.deposit_refund_due_at AT TIME ZONE
            (SELECT timezone FROM public.businesses WHERE id = NEW.business_id), 'DD/MM HH24:MI') || '.',
        jsonb_build_object('type', 'refund_pending', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  IF fee > 0 THEN
    NEW.platform_fee := fee;
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + fee WHERE id = NEW.business_id;
    PERFORM set_config('coco.business_admin', 'off', true);
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.business_reschedule_service(p_order_id uuid, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  UPDATE public.orders
  SET scheduled_for = p_at, proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Tu cita cambió de fecha',
    'Nueva fecha: ' || to_char(p_at AT TIME ZONE ord.timezone, 'DD/MM HH24:MI'),
    jsonb_build_object('type', 'order_rescheduled', 'orderId', p_order_id)
  );
END $function$
;

CREATE OR REPLACE FUNCTION public.business_set_deposit_paid(p_order_id uuid, p_paid boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  UPDATE public.orders
  SET deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END,
      deposit_reported_at = CASE WHEN p_paid THEN deposit_reported_at ELSE NULL END
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  IF p_paid THEN
    PERFORM public.send_push(
      ARRAY[ord.client_id],
      'Apartado recibido',
      'El negocio confirmó tu apartado de $' || to_char(ord.deposit_amount, 'FM999990.00'),
      jsonb_build_object('type', 'deposit_received', 'orderId', p_order_id)
    );
  END IF;
END $function$
;

-- El negocio propone otro horario para una cita pendiente o confirmada.
CREATE OR REPLACE FUNCTION public.business_propose_reschedule(p_order_id uuid, p_at timestamptz, p_note text DEFAULT NULL)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  expiry timestamptz;
BEGIN
  SELECT o.id, o.business_id, o.client_id, o.status, o.fulfillment, o.scheduled_for, o.duration_minutes,
         b.timezone, b.service_slot_minutes, coalesce(b."openingHours", '[]'::jsonb) AS hours
  INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status NOT IN ('pending', 'accepted') OR ord.scheduled_for <= now() THEN
    RAISE EXCEPTION 'Solo se propone otro horario en una cita pendiente o confirmada que aún no llega';
  END IF;
  IF p_at IS NULL OR p_at <= now() OR p_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'Elige una fecha futura (máximo 60 días)';
  END IF;
  IF p_at = ord.scheduled_for THEN
    RAISE EXCEPTION 'Elige un horario distinto al de la cita';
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
  expiry := least(now() + make_interval(hours => public.platform_setting('service_proposal_hours')::int), ord.scheduled_for);
  IF expiry < now() + interval '10 minutes' THEN
    RAISE EXCEPTION 'La cita es muy pronto para proponer otro horario: cancélala o confírmala';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET proposed_for = p_at, proposal_expires_at = expiry,
      proposal_note = nullif(left(btrim(coalesce(p_note, '')), 200), '')
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'El negocio propone otro horario',
    'Nuevo horario: ' || to_char(p_at AT TIME ZONE ord.timezone, 'DD/MM HH24:MI') || '. Respóndelo antes de '
      || to_char(expiry AT TIME ZONE ord.timezone, 'DD/MM HH24:MI') || ' o la cita se cancela.',
    jsonb_build_object('type', 'reschedule_proposed', 'orderId', p_order_id)
  );
END $$;

-- El cliente acepta o rechaza el horario propuesto. Rechazar cancela la cita sin culpa suya: devolucion completa.
CREATE OR REPLACE FUNCTION public.client_respond_reschedule(p_order_id uuid, p_accept boolean)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  owner_id uuid;
  tz text;
  res text;
BEGIN
  SELECT o.id, o.client_id, o.business_id, o.status, o.fulfillment, o.proposed_for, o.proposal_expires_at, o.duration_minutes
  INTO ord FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status NOT IN ('pending', 'accepted') OR ord.proposed_for IS NULL THEN
    RAISE EXCEPTION 'Esta cita no tiene un horario por responder';
  END IF;
  IF ord.proposal_expires_at <= now() THEN
    RAISE EXCEPTION 'La propuesta ya venció';
  END IF;
  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = ord.business_id;

  PERFORM set_config('coco.service_action', 'on', true);
  IF p_accept THEN
    PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
    IF NOT public.service_slot_free(ord.business_id, ord.proposed_for, p_order_id, ord.duration_minutes) THEN
      PERFORM set_config('coco.service_action', 'off', true);
      RAISE EXCEPTION 'Ese horario ya no está disponible: pide al negocio que te proponga otro';
    END IF;
    UPDATE public.orders
    SET scheduled_for = proposed_for, proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
    WHERE id = p_order_id;
    PERFORM public.send_push(ARRAY[owner_id], 'El cliente aceptó el nuevo horario',
      'La cita quedó para el ' || to_char((SELECT scheduled_for FROM public.orders WHERE id = p_order_id) AT TIME ZONE tz, 'DD/MM HH24:MI') || '.',
      jsonb_build_object('type', 'reschedule_accepted', 'orderId', p_order_id));
    res := 'accepted';
  ELSE
    UPDATE public.orders
    SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'El cliente no aceptó el nuevo horario',
        proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
    WHERE id = p_order_id;
    SELECT coalesce(deposit_refund, 'none') INTO res FROM public.orders WHERE id = p_order_id;
  END IF;
  PERFORM set_config('coco.service_action', 'off', true);
  RETURN res;
END $$;

-- Cancela las propuestas que el cliente dejo sin responder. Si ya habia depositado, el negocio debe devolverlo.
CREATE OR REPLACE FUNCTION public.expire_reschedule_proposals() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'El cliente no confirmó el nuevo horario',
      proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL, updated_at = now()
  WHERE proposed_for IS NOT NULL AND proposal_expires_at <= now() AND status IN ('pending', 'accepted');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.expire_reschedule_proposals() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('expire-reschedule-proposals', '* * * * *', 'SELECT public.expire_reschedule_proposals()');

-- El cliente avisa que ya transfirio el apartado.
CREATE OR REPLACE FUNCTION public.client_report_deposit(p_order_id uuid)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  owner_id uuid;
BEGIN
  SELECT id, client_id, business_id, status, fulfillment, deposit_amount, deposit_paid_at, deposit_reported_at, client_name
  INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por pagar';
  END IF;
  IF ord.deposit_paid_at IS NOT NULL OR ord.deposit_reported_at IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET deposit_reported_at = now() WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = ord.business_id;
  PERFORM public.send_push(
    ARRAY[owner_id],
    'El cliente dice que ya depositó',
    coalesce(ord.client_name, 'Tu cliente') || ' transfirió $' || to_char(ord.deposit_amount, 'FM999999990.00') || '. Revisa tu cuenta y confirma el apartado.',
    jsonb_build_object('type', 'deposit_reported', 'orderId', p_order_id)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.business_propose_reschedule(uuid, timestamptz, text), public.client_respond_reschedule(uuid, boolean), public.client_report_deposit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_propose_reschedule(uuid, timestamptz, text), public.client_respond_reschedule(uuid, boolean), public.client_report_deposit(uuid) TO authenticated;
