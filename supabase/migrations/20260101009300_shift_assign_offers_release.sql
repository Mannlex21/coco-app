-- L-69: el dueño no asigna a un repartidor propio fuera de su horario (orders_guard_update).
-- L-70: driver_offers no muestra ofertas a un repartidor en turno con su negocio.
-- L-71: driver_release_order no suelta un mandado «pasa por el dinero» antes de recoger el adelanto.
-- Funciones tomadas de la definición vigente en la base (pg_get_functiondef) con solo esos cambios.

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

CREATE OR REPLACE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, business_id uuid, created_at timestamp with time zone, updated_at timestamp with time zone, subtotal numeric, delivery_cost numeric, total numeric, business_name text, business_address text, business_phone text, business_logo_url text, business_location jsonb, delivery_distance_km numeric, offer_expires_at timestamp with time zone, items jsonb, kind text, errand_type text, errand_description text, errand_payment text, my_counteroffer numeric, min_vehicle text, driver_fee numeric, free_shipping boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         coalesce(b.name, 'Mandado'), coalesce(b.address, ''), coalesce(b.phone, ''), b."logoUrl", b.location,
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
         o.driver_fee, o.free_shipping
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    -- L-70: en turno con su negocio no toma ofertas (accept_independent_order lo rechaza): se retiran al instante.
    AND NOT public.driver_on_shift(auth.uid())
    AND public.driver_vehicle_ok(auth.uid(), o.min_vehicle)
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$function$;

CREATE OR REPLACE FUNCTION public.driver_release_order(p_order_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT o.business_id, o.status, o.driver_id, o.advance_collected_at, o.kind, o.errand_payment, o.subtotal, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ya recogiste el dinero del cliente: repórtalo como problema para resolverlo';
  END IF;
  -- L-71: mandado «pasa por el dinero»: antes de recoger el adelanto tampoco se suelta (COCO_PROJECT.md).
  IF ord.kind = 'errand' AND ord.errand_payment = 'driver_picks_up' AND ord.subtotal > 0 THEN
    RAISE EXCEPTION 'Primero recoge el dinero con el cliente; si hay un problema, repórtalo';
  END IF;
  IF ord.status <> 'assigned' THEN
    RAISE EXCEPTION 'Solo puedes soltar un pedido que aún no recoges';
  END IF;

  PERFORM set_config('coco.driver_release', 'on', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = p_order_id;

  SELECT coalesce(name, 'El repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'drivers', ord.owner_id),
    'Pedido liberado',
    driver_name || ' soltó el pedido: ' || left(btrim(p_reason), 120),
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id)
  );
END $function$;
