-- Estado «ready» (listo para recoger), solo para pedidos de negocio que el cliente recoge.
-- Las funciones van completas: es su definición anterior más el estado nuevo.
ALTER TABLE public.orders DROP CONSTRAINT orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check CHECK (
  status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit', 'delivered', 'cancelled')
  AND (status <> 'ready' OR (fulfillment = 'pickup' AND kind = 'business'))
) NOT VALID;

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
     OR (NEW.address_id IS DISTINCT FROM OLD.address_id
         AND NOT (NEW.address_id IS NULL
                  AND NOT EXISTS (SELECT 1 FROM public.user_addresses a WHERE a.id = OLD.address_id)))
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
     OR (NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
         AND NOT (NEW.vehicle_id IS NULL
                  AND NOT EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.id = OLD.vehicle_id)))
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
    ELSIF OLD.status = 'accepted' AND NEW.status = 'ready' AND OLD.fulfillment = 'pickup' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_advance') THEN
        RAISE EXCEPTION 'No tienes permiso para avanzar pedidos';
      END IF;
    ELSIF OLD.status IN ('accepted', 'ready') AND NEW.status = 'delivered' AND OLD.fulfillment = 'pickup' THEN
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
    ELSIF OLD.status IN ('pending','accepted','ready','assigned') AND NEW.status = 'cancelled' THEN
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

  IF NEW.kind = 'business' AND NEW.payment_method = 'card' AND NEW.card_paid_at IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.fulfillment <> 'service' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_new'),
        CASE NEW.fulfillment WHEN 'service' THEN 'Nueva solicitud de cita' WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
        coalesce(NEW.client_name, 'Un cliente') || CASE WHEN NEW.scheduled_for IS NOT NULL THEN ' · ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM FMHH12:MI am') ELSE '' END || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  -- (a) El negocio acepta: el cliente se entera en todos los modos (a domicilio incluido).
  ELSIF NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    PERFORM public.send_push(
      ARRAY[NEW.client_id],
      CASE NEW.fulfillment WHEN 'service' THEN 'Cita confirmada' WHEN 'delivery' THEN 'Pedido aceptado' ELSE 'Pedido confirmado' END,
      CASE WHEN NEW.scheduled_for IS NOT NULL
        THEN CASE WHEN NEW.fulfillment = 'service' THEN 'Te esperan el ' ELSE 'Programado para el ' END || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM FMHH12:MI am')
        ELSE 'El negocio está preparando tu pedido' END,
      jsonb_build_object('type', 'order_confirmed', 'orderId', NEW.id)
    );
  -- Para recoger: el negocio avisa que ya está listo.
  ELSIF NEW.status = 'ready' AND OLD.status = 'accepted' THEN
    PERFORM public.send_push(
      ARRAY[NEW.client_id],
      'Tu pedido está listo',
      'Ya puedes pasar a recogerlo en ' || (SELECT b.name FROM public.businesses b WHERE b.id = NEW.business_id),
      -- Mismo tipo que «Pedido confirmado»: respeta esa preferencia y abre el pedido.
      jsonb_build_object('type', 'order_confirmed', 'orderId', NEW.id)
    );
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    -- (f) Cancelado por el negocio: el cliente se entera en todos los modos (a domicilio incluido).
    IF NEW.cancelled_by = 'business' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE NEW.fulfillment WHEN 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El negocio canceló tu pedido'),
        jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    -- (g) Vencio porque el negocio no respondio (expire_pending_orders): avisa al negocio y al cliente.
    -- Va antes que el apartado: si vencio sin respuesta, la causa es el negocio, no el apartado.
    ELSIF NEW.cancelled_by = 'system' AND OLD.status = 'pending'
          AND NEW.cancellation_reason = 'El negocio no respondió a tiempo' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        CASE WHEN NEW.fulfillment = 'service'
          THEN 'El negocio no respondió y tu cita se canceló'
          ELSE 'El negocio no respondió y tu pedido se canceló' END,
        jsonb_build_object('type', 'order_expired_client', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' AND NEW.deposit_amount > 0 AND NEW.cancellation_reason = 'No se recibió el apartado a tiempo'
          AND NEW.deposit_paid_at IS NULL THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita liberada' ELSE 'Encargo cancelado' END,
        CASE WHEN NEW.fulfillment = 'service' THEN 'No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.' ELSE 'No recibimos tu anticipo a tiempo y el encargo se canceló. Puedes volver a pedirlo.' END,
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita liberada por falta de apartado' ELSE 'Encargo sin anticipo' END,
        coalesce(NEW.client_name, 'El cliente') || ' no pagó a tiempo y se canceló',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
    -- Resto de cancelaciones del sistema (el cliente no respondió o rechazó un nuevo horario): el motivo
    -- real, no «No respondiste a tiempo», que culpaba al negocio.
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El pedido se canceló automáticamente'),
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.account_deletion_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'businessesDeleted', (
      SELECT count(*) FROM public.businesses b
      WHERE b."ownerId" = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id)),
    'businessesKept', (
      SELECT count(*) FROM public.businesses b
      WHERE b."ownerId" = auth.uid() AND EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id)),
    'ordersInProgress', (
      SELECT count(*) FROM public.orders o
      WHERE o.status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')
        AND (o.client_id = auth.uid() OR o.driver_id = auth.uid()
             OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = auth.uid()))),
    'ordersKept', (
      SELECT count(*) FROM public.orders o
      WHERE o.client_id = auth.uid() OR o.driver_id = auth.uid()
         OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = auth.uid())),
    'debt', (
      SELECT coalesce(sum("weeklyDebt"), 0) FROM public.businesses WHERE "ownerId" = auth.uid())
      + greatest(public.billing_balance(NULL, auth.uid()), 0),
    'cashToHand', public.account_cash_to_hand(auth.uid()),
    'refundsPending', public.account_refunds_pending(auth.uid())
  )
$function$;

CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  keep_auth boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')
      AND (o.client_id = uid OR o.driver_id = uid
           OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid))
  ) THEN
    RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid AND coalesce("weeklyDebt", 0) > 0) THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  IF public.billing_balance(NULL, uid) > 0 THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  IF public.account_cash_to_hand(uid) > 0 THEN
    RAISE EXCEPTION 'Tienes efectivo de pedidos que el negocio no ha confirmado. Entrégalo y pide que lo confirme';
  END IF;
  IF public.account_refunds_pending(uid) > 0 THEN
    RAISE EXCEPTION 'Tienes apartados por devolver a tus clientes. Devuélvelos antes de eliminar tu cuenta';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);

  -- Negocios: sin pedidos se borran; con pedidos se desactivan y se despersonalizan.
  DELETE FROM public.products
  WHERE business_id IN (
    SELECT b.id FROM public.businesses b
    WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id));
  DELETE FROM public.businesses b
  WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id);
  UPDATE public.businesses
  SET status = 'inactive', "isOpen" = false, "autoSchedule" = false,
      "autoAssignDrivers" = false, "autoAssignIndependents" = false,
      phone = '', description = NULL, "logoUrl" = NULL, "coverUrl" = NULL
  WHERE "ownerId" = uid;

  -- Datos propios de la cuenta
  DELETE FROM public.push_tokens WHERE user_id = uid;
  DELETE FROM public.user_addresses WHERE user_id = uid;
  DELETE FROM public.business_drivers WHERE driver_id = uid;
  DELETE FROM public.driver_link_codes WHERE driver_id = uid;
  DELETE FROM public.driver_availability WHERE driver_id = uid;
  DELETE FROM public.driver_vehicles WHERE driver_id = uid;
  DELETE FROM public.driver_payment_info WHERE driver_id = uid;
  DELETE FROM public.order_offers WHERE driver_id = uid;
  DELETE FROM public.code_redeem_attempts WHERE user_id = uid;

  keep_auth := EXISTS (SELECT 1 FROM public.orders WHERE client_id = uid OR driver_id = uid)
            OR EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid);

  IF keep_auth THEN
    UPDATE public.users
    SET name = 'Usuario eliminado', phone = NULL, email = NULL, avatar_url = NULL, fcm_token = NULL,
        last_active_business_id = NULL, status = 'suspended',
        notification_prefs = '{}'::jsonb, updated_at = now()
    WHERE id = uid;
    DELETE FROM auth.identities WHERE user_id = uid;
    DELETE FROM auth.sessions WHERE user_id = uid;
    UPDATE auth.users
    SET email = 'eliminado-' || uid || '@eliminado.invalid', phone = NULL,
        encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
        banned_until = 'infinity', updated_at = now()
    WHERE id = uid;
  ELSE
    DELETE FROM public.users WHERE id = uid;
    DELETE FROM auth.users WHERE id = uid;
  END IF;

  PERFORM public.anonymize_client_orders(uid);
  PERFORM set_config('coco.business_admin', 'off', true);
END $function$;

CREATE OR REPLACE FUNCTION public.app_admin_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  today date := (now() AT TIME ZONE 'America/Mexico_City')::date;

BEGIN

  PERFORM public.assert_admin();

  RETURN jsonb_build_object(

    'businesses_active',    (SELECT count(*) FROM public.businesses WHERE status = 'active'),

    'businesses_pending',   (SELECT count(*) FROM public.businesses WHERE status = 'pending_approval'),

    'businesses_suspended', (SELECT count(*) FROM public.businesses WHERE status = 'suspended'),

    'clients',              (SELECT count(*) FROM public.user_roles WHERE role = 'client'),

    'owners',               (SELECT count(*) FROM public.user_roles WHERE role = 'business'),

    'drivers',              (SELECT count(*) FROM public.user_roles WHERE role = 'driver'),

    'drivers_online',       (SELECT count(*) FROM public.driver_availability WHERE is_online),

    'users_suspended',      (SELECT count(*) FROM public.users u WHERE u.status = 'suspended' OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = 'suspended')),

    'reports_open',         (SELECT count(*) FROM public.service_reports WHERE status = 'open'),
    'client_reports_open',  (SELECT count(*) FROM public.client_reports WHERE status = 'open'),

    'orders_today',         (SELECT count(*) FROM public.orders WHERE (created_at AT TIME ZONE 'America/Mexico_City')::date = today),

    'orders_active',        (SELECT count(*) FROM public.orders WHERE status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')),

    'orders_7d',            (SELECT count(*) FROM public.orders WHERE created_at >= now() - interval '7 days'),

    'delivered_7d',         (SELECT count(*) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'gmv_7d',               (SELECT coalesce(sum(total), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'fees_7d',              (SELECT coalesce(sum(platform_fee), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'debt_total',           (SELECT coalesce(sum("weeklyDebt"), 0) FROM public.businesses),

    'businesses_in_debt',   (SELECT count(*) FROM public.businesses WHERE coalesce("weeklyDebt", 0) > 0)

  );

END $function$;

CREATE OR REPLACE FUNCTION public.app_admin_orders(p_status text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, status text, kind text, fulfillment text, business_name text, client_name text, driver_name text, total numeric, platform_fee numeric, payment_status text, created_at timestamp with time zone, needs_review boolean, review_distance_m numeric, payment_method text, pin_required boolean, pin_released boolean, own_driver boolean, pin_confirmed boolean, liability text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id, o.status::text, o.kind::text, o.fulfillment::text, b.name::text, o.client_name::text, d.name::text,
         o.total::numeric, o.platform_fee::numeric, o.payment_status::text, o.created_at,
         o.needs_review,
         -- NULL: no habia ubicacion reciente al entregar (o la direccion no tiene pin).
         CASE WHEN o.status = 'delivered' AND public.geo_valid(o.delivery_location) AND public.geo_valid(o.delivered_location)
              THEN round(public.geo_distance_m(o.delivery_location, o.delivered_location)::numeric) END,
         o.payment_method::text, o.pin_required, o.pin_released_at IS NOT NULL, o.driver_type IS NOT DISTINCT FROM 'business',
         o.status = 'delivered' AND o.pin_required AND o.pin_released_at IS NULL AND o.auto_closed_at IS NULL
           AND o.driver_id IS NOT NULL,
         CASE WHEN o.status = 'delivered' THEN public.chargeback_liability(o.id) END
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  WHERE (p_status IS NULL
         OR (p_status = 'active' AND o.status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit'))
         OR o.status = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR b.name ILIKE '%' || btrim(p_search) || '%'
         OR o.client_name ILIKE '%' || btrim(p_search) || '%'
         OR o.id::text ILIKE btrim(p_search) || '%')
  ORDER BY o.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $function$;

CREATE OR REPLACE FUNCTION public.app_admin_transfer_business(p_business uuid, p_email text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  target record;
  o record;
  n integer := 0;
BEGIN
  PERFORM public.assert_admin();
  SELECT id, name, "ownerId" AS owner_id INTO biz FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  SELECT id, role, status INTO target FROM public.users WHERE lower(email) = lower(btrim(p_email));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No hay una cuenta con ese correo: pide que se registre primero';
  END IF;
  IF target.id = biz.owner_id THEN
    RAISE EXCEPTION 'Esa cuenta ya es la dueña del negocio';
  END IF;
  IF target.role = 'admin' OR target.status = 'suspended' THEN
    RAISE EXCEPTION 'Esa cuenta no puede tener negocios';
  END IF;
  -- El dinero apartado lo cobró el dueño anterior: hay que resolverlo antes.
  IF EXISTS (SELECT 1 FROM public.orders WHERE business_id = p_business AND (
       deposit_refund = 'pending'
       OR (deposit_paid_at IS NOT NULL AND status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')))) THEN
    RAISE EXCEPTION 'Hay apartados o anticipos cobrados sin entregar o devolver: resuélvelos antes de transferir';
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (target.id, 'business') ON CONFLICT DO NOTHING;

  PERFORM set_config('coco.transit_resolve', 'on', true);
  FOR o IN
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'El negocio cambió de dueño'
    WHERE business_id = p_business AND status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')
    RETURNING id, client_id
  LOOP
    n := n + 1;
    PERFORM public.send_push(ARRAY[o.client_id], 'Pedido cancelado', biz.name || ' canceló tu pedido por un cambio de administración.',
      jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', o.id));
  END LOOP;
  PERFORM set_config('coco.transit_resolve', 'off', true);

  DELETE FROM public.business_payment_info WHERE business_id = p_business;
  DELETE FROM public.business_staff WHERE business_id = p_business;
  DELETE FROM public.business_drivers WHERE business_id = p_business;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET "ownerId" = target.id, "isOpen" = false, "autoSchedule" = false, "updatedAt" = now()
  WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);

  PERFORM public.send_push(ARRAY[target.id], 'Ya eres dueño de ' || biz.name,
    'Revisa tus datos de pago y abre el negocio cuando quieras.', jsonb_build_object('type', 'business_status'));
  PERFORM public.admin_log('transfer_business', 'business', p_business::text,
    jsonb_build_object('from', biz.owner_id, 'to', target.id, 'cancelled_orders', n));
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.set_business_active(p_business_id uuid, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz public.businesses;
BEGIN
  SELECT * INTO biz FROM public.businesses WHERE id = p_business_id FOR UPDATE;
  IF NOT FOUND OR biz."ownerId" <> auth.uid() THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF biz.status = 'suspended' THEN
    RAISE EXCEPTION 'El negocio está suspendido';
  END IF;

  IF p_active THEN
    IF biz.status <> 'inactive' THEN
      RETURN;
    END IF;
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses
    SET status = coalesce("deactivatedFrom", 'active'), "deactivatedFrom" = NULL
    WHERE id = p_business_id;
  ELSE
    IF biz.status = 'inactive' THEN
      RETURN;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.orders
      WHERE business_id = p_business_id AND status IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit')
    ) THEN
      RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de desactivar el negocio';
    END IF;
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses
    SET status = 'inactive', "deactivatedFrom" = biz.status, "isOpen" = false
    WHERE id = p_business_id;
  END IF;
  PERFORM set_config('coco.business_admin', 'off', true);
END $function$;

CREATE OR REPLACE FUNCTION public.client_cancel_order(p_order uuid, p_reason text DEFAULT NULL::text, p_code text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o record;
  note text := nullif(btrim(coalesce(p_reason, '')), '');
  label text;
  mins int := public.platform_setting('order_cancel_after_minutes')::int;
BEGIN
  SELECT kind, fulfillment, client_id, business_id, driver_id, status, accepted_at, scheduled_for,
         deposit_paid_at, deposit_reported_at, cancel_requested_at INTO o
  FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'business' OR o.fulfillment = 'service' OR o.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF o.status NOT IN ('pending', 'accepted', 'ready', 'assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Ya no puedes cancelar este pedido';
  END IF;

  IF o.status = 'pending' THEN
    IF note IS NULL THEN
      RAISE EXCEPTION 'Indica el motivo';
    END IF;
    label := note;
  ELSE
    label := CASE p_code
      WHEN 'overdue' THEN 'No llegó en el tiempo máximo'
      WHEN 'mutual' THEN 'De común acuerdo con el negocio'
      WHEN 'other' THEN 'Otro motivo'
    END;
    IF label IS NULL THEN
      RAISE EXCEPTION 'El negocio ya aceptó: elige un motivo válido para cancelar';
    END IF;
    note := label || coalesce(': ' || note, '');
  END IF;

  -- Con anticipo de por medio, o por otro motivo, decide el administrador.
  IF p_code = 'other' AND o.status <> 'pending' OR o.deposit_paid_at IS NOT NULL OR o.deposit_reported_at IS NOT NULL THEN
    PERFORM public.errand_add_report(p_order, o.driver_id, left(label, 80), note);
    RETURN 'review';
  END IF;

  IF o.status <> 'pending' AND p_code = 'mutual' THEN
    IF o.cancel_requested_at IS NULL THEN
      PERFORM set_config('coco.transit_resolve', 'on', true);
      UPDATE public.orders SET cancel_requested_at = now() WHERE id = p_order;
      PERFORM set_config('coco.transit_resolve', 'off', true);
      PERFORM public.send_push(
        public.business_notify_targets(o.business_id, 'orders_updates'),
        'El cliente pide cancelar', 'Confirma o rechaza la cancelación del pedido.',
        jsonb_build_object('type', 'order_cancel_request', 'orderId', p_order));
    END IF;
    RETURN 'requested';
  END IF;

  IF o.status <> 'pending' THEN
    -- Recogida en tienda: el que tarda en pasar es el cliente.
    IF o.fulfillment <> 'delivery' THEN
      RAISE EXCEPTION 'Ese motivo solo aplica a envíos a domicilio';
    END IF;
    IF now() < greatest(o.accepted_at, o.scheduled_for) + make_interval(mins => mins) THEN
      RAISE EXCEPTION 'Podrás cancelar por atraso después de % minutos', mins;
    END IF;
    PERFORM public.errand_add_report(p_order, o.driver_id, label, note);
  END IF;

  -- transit_resolve: el guard de pedidos no frena la cancelación aunque el cliente sea también del negocio.
  PERFORM set_config('coco.transit_resolve', 'on', true);
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'client', cancellation_reason = left(note, 200),
    cancel_requested_at = NULL WHERE id = p_order;
  PERFORM set_config('coco.transit_resolve', 'off', true);
  RETURN 'cancelled';
END $function$;

CREATE OR REPLACE FUNCTION public.business_cancel_respond(p_order uuid, p_accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  o record;
BEGIN
  SELECT kind, client_id, business_id, status, cancel_requested_at INTO o
  FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'business' OR NOT public.has_business_permission(o.business_id, 'orders_cancel') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF o.status NOT IN ('accepted', 'ready', 'assigned', 'in_transit') OR o.cancel_requested_at IS NULL THEN
    RAISE EXCEPTION 'No hay una cancelación por responder';
  END IF;
  PERFORM set_config('coco.transit_resolve', 'on', true);
  IF p_accept THEN
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'client',
      cancellation_reason = 'De común acuerdo', cancel_requested_at = NULL WHERE id = p_order;
  ELSE
    UPDATE public.orders SET cancel_requested_at = NULL WHERE id = p_order;
  END IF;
  PERFORM set_config('coco.transit_resolve', 'off', true);
  -- Al repartidor y al negocio ya les avisa el trigger de cancelación.
  PERFORM public.send_push(ARRAY[o.client_id],
    CASE WHEN p_accept THEN 'Pedido cancelado' ELSE 'Cancelación rechazada' END,
    CASE WHEN p_accept THEN 'El negocio aceptó la cancelación.' ELSE 'El negocio no aceptó cancelar.' END,
    jsonb_build_object('type', 'order_cancel_response', 'orderId', p_order));
END $function$;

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
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'deposit_manage') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted', 'ready') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por confirmar';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET total = CASE WHEN fulfillment = 'service' THEN total
                     ELSE subtotal + delivery_cost - CASE WHEN p_paid THEN deposit_amount ELSE 0 END END,
      deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END,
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
END $function$;

CREATE OR REPLACE FUNCTION public.client_report_deposit(p_order_id uuid, p_proof_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, client_id, business_id, status, fulfillment, deposit_amount, deposit_paid_at, deposit_reported_at, client_name
  INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted', 'ready') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por pagar';
  END IF;
  IF ord.deposit_paid_at IS NOT NULL OR ord.deposit_reported_at IS NOT NULL THEN
    RETURN;
  END IF;
  -- El comprobante debe estar en la carpeta privada del propio cliente para esta cita.
  IF p_proof_url IS NULL OR char_length(p_proof_url) > 500
     OR p_proof_url NOT LIKE 'customers/' || auth.uid()::text || '/deposits/' || p_order_id::text || '/%' THEN
    RAISE EXCEPTION 'Sube la foto de tu comprobante de transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET deposit_reported_at = now(), deposit_proof_url = p_proof_url WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'orders_updates'),
    'El cliente dice que ya depositó',
    coalesce(ord.client_name, 'Tu cliente') || ' transfirió $' || to_char(ord.deposit_amount, 'FM999999990.00') || ' y subió su comprobante. Revisa tu cuenta y confirma el apartado.',
    jsonb_build_object('type', 'deposit_reported', 'orderId', p_order_id)
  );
END $function$;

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
    WHERE (fulfillment = 'service' OR scheduled_for IS NOT NULL) AND status IN ('pending', 'accepted', 'ready')
      AND deposit_amount > 0 AND deposit_paid_at IS NULL AND deposit_due_at <= now()
      -- Si el cliente avisó que ya depositó, el negocio debe confirmarlo o rechazarlo: no se libera sola.
      AND deposit_reported_at IS NULL
    RETURNING id
  )
  SELECT count(*) INTO n FROM released;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.close_stale_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  hrs int := public.platform_setting('order_auto_close_hours')::int;
  r record;
  n int := 0;
BEGIN
  IF hrs <= 0 THEN
    RETURN 0;
  END IF;

  -- Aviso unas 2 horas antes (la tarea corre cada hora: la ventana es de una hora).
  IF hrs > 2 THEN
    FOR r IN
      SELECT o.id, o.business_id, public.order_was_offered(o.id) AS offered FROM public.orders o
      WHERE o.kind = 'business' AND o.fulfillment = 'delivery' AND o.status = 'accepted' AND o.driver_id IS NULL
        AND greatest(o.accepted_at, o.scheduled_for) <= now() - make_interval(hours => hrs - 2)
        AND greatest(o.accepted_at, o.scheduled_for) > now() - make_interval(hours => hrs - 1)
    LOOP
      PERFORM public.send_push(public.business_notify_targets(r.business_id, 'orders_updates'),
        'Pedido sin repartidor',
        'En unas 2 horas se cancela solo' || CASE WHEN r.offered THEN '. Asigna un repartidor o cancélalo.'
          ELSE ' y cuenta como cancelación tuya. Asígnalo u ofrécelo a un independiente.' END,
        jsonb_build_object('type', 'order_updates', 'orderId', r.id));
    END LOOP;
  END IF;

  -- Nunca salio: se cancela. Si el negocio no lo asigno ni lo ofrecio, cuenta como cancelacion suya
  -- (orders_zz_cancel_fee) y el cliente puede decir que si lo recibio.
  FOR r IN
    SELECT o.id, o.business_id, public.order_was_offered(o.id) AS offered FROM public.orders o
    WHERE o.kind = 'business' AND o.fulfillment = 'delivery' AND o.status = 'accepted' AND o.driver_id IS NULL
      AND greatest(o.accepted_at, o.scheduled_for) < now() - make_interval(hours => hrs)
    LIMIT 200
  LOOP
    BEGIN
      UPDATE public.orders
      SET status = 'cancelled',
          cancelled_by = CASE WHEN r.offered THEN 'system' ELSE 'business' END,
          cancellation_reason = CASE WHEN r.offered THEN 'Ningún repartidor tomó el pedido'
                                     ELSE 'El negocio no envió el pedido' END
      WHERE id = r.id;
      -- Las del sistema ya avisan al negocio (orders_push_notify); al cliente le falta.
      IF r.offered THEN
        PERFORM public.send_push(ARRAY[(SELECT o.client_id FROM public.orders o WHERE o.id = r.id)],
          'Pedido cancelado', 'Ningún repartidor tomó tu pedido',
          jsonb_build_object('type', 'order_expired_client', 'orderId', r.id));
      ELSE
        PERFORM public.send_push(public.business_notify_targets(r.business_id, 'orders_updates'),
          'Pedido cancelado', 'No enviaste el pedido y se canceló: cuenta como cancelación tuya.',
          jsonb_build_object('type', 'order_cancelled', 'orderId', r.id));
      END IF;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo cancelar el pedido %: %', r.id, SQLERRM;
    END;
  END LOOP;

  -- Lo que salio y nadie cerro se da por hecho. Un programado cuenta desde su fecha, no desde que se acepto.
  FOR r IN
    SELECT o.id FROM public.orders o
    WHERE ((o.fulfillment = 'service' AND o.status = 'accepted' AND o.scheduled_for < now() - make_interval(hours => hrs))
        OR (o.fulfillment <> 'service' AND greatest(o.accepted_at, o.scheduled_for) < now() - make_interval(hours => hrs)
            AND (o.status IN ('assigned', 'in_transit') OR (o.fulfillment = 'pickup' AND o.status IN ('accepted', 'ready')))))
      AND o.cancel_requested_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.errand_reports e WHERE e.order_id = o.id AND e.status = 'pending')
    LIMIT 200
  LOOP
    BEGIN
      UPDATE public.orders SET status = 'delivered', auto_closed_at = now() WHERE id = r.id;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo cerrar el pedido %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN n;
END $function$;
