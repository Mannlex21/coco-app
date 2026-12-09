-- Correcciones de la ronda de QA del 08-Dic-2026 (BUG-29, 30, 32 y L-01, 02, 04, 05, 06, 08, 09, 10, 12).
-- BUG-31 (mensajes de red) y la campana de notificaciones son solo de las apps.


-- ======================================================================
-- BUG-29: un repartidor no sale del negocio con un pedido en curso; si lo saca el dueño, el pedido vuelve a "accepted"
-- ======================================================================

CREATE OR REPLACE FUNCTION public.business_drivers_guard_delete() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  -- Un pedido en camino ya tiene la mercancia y el dinero en manos del repartidor: nadie lo quita hasta que lo entregue.
  IF uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.orders
    WHERE business_id = OLD.business_id AND driver_id = OLD.driver_id AND driver_type = 'business' AND status = 'in_transit'
  ) THEN
    RAISE EXCEPTION '%', CASE WHEN uid = OLD.driver_id
      THEN 'Tienes un pedido en camino de este negocio: entrégalo antes de salir'
      ELSE 'Este repartidor tiene un pedido en camino: espera a que lo entregue para quitarlo' END;
  END IF;

  -- El repartidor no se va con un pedido asignado: lo suelta (driver_release_order) o lo reasigna el dueno.
  IF uid = OLD.driver_id THEN
    IF EXISTS (
      SELECT 1 FROM public.orders
      WHERE business_id = OLD.business_id AND driver_id = OLD.driver_id AND driver_type = 'business' AND status = 'assigned'
    ) THEN
      RAISE EXCEPTION 'Tienes un pedido asignado de este negocio: suéltalo o pide al negocio que lo reasigne antes de salir';
    END IF;
    RETURN OLD;
  END IF;

  -- Lo saca el dueno (o el sistema): sus pedidos asignados vuelven a "accepted" para reasignarlos o mandarlos a independientes.
  UPDATE public.orders
  SET status = 'accepted', driver_id = NULL, driver_type = NULL
  WHERE business_id = OLD.business_id AND driver_id = OLD.driver_id AND driver_type = 'business' AND status = 'assigned';
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS business_drivers_guard_delete ON public.business_drivers;
CREATE TRIGGER business_drivers_guard_delete BEFORE DELETE ON public.business_drivers
  FOR EACH ROW EXECUTE FUNCTION public.business_drivers_guard_delete();


-- ======================================================================
-- BUG-30: la zona horaria del negocio sale del estado de su domicilio
-- ======================================================================

CREATE OR REPLACE FUNCTION public.timezone_for_state(p_state text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE lower(translate(btrim(coalesce(p_state, '')), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'))
    WHEN 'sinaloa' THEN 'America/Mazatlan'
    WHEN 'nayarit' THEN 'America/Mazatlan'
    WHEN 'baja california sur' THEN 'America/Mazatlan'
    WHEN 'sonora' THEN 'America/Hermosillo'
    WHEN 'baja california' THEN 'America/Tijuana'
    WHEN 'quintana roo' THEN 'America/Cancun'
    ELSE 'America/Mexico_City'
  END
$$;

-- Al crear el negocio o al cambiar el estado de su domicilio. Si el dueno ajusta la zona a mano en Horarios
-- se respeta mientras el estado no cambie.
CREATE OR REPLACE FUNCTION public.businesses_set_timezone() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
DECLARE
  st text := nullif(btrim(coalesce(NEW.address_parts->>'state', '')), '');
BEGIN
  IF st IS NOT NULL AND (TG_OP = 'INSERT' OR st IS DISTINCT FROM nullif(btrim(coalesce(OLD.address_parts->>'state', '')), '')) THEN
    NEW.timezone := public.timezone_for_state(st);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS businesses_set_timezone ON public.businesses;
CREATE TRIGGER businesses_set_timezone BEFORE INSERT OR UPDATE OF address_parts ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_set_timezone();

UPDATE public.businesses
SET timezone = public.timezone_for_state(address_parts->>'state')
WHERE nullif(btrim(coalesce(address_parts->>'state', '')), '') IS NOT NULL
  AND timezone IS DISTINCT FROM public.timezone_for_state(address_parts->>'state');


-- ======================================================================
-- BUG-32: el envio gratis no deja a un repartidor independiente cobrando menos que su tarifa (opcion A); opcion B lista con un ajuste
-- ======================================================================

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('delivery_free_requires_fee_cover', 1, 'El envío gratis solo aplica si el subtotal alcanza la tarifa del repartidor independiente (1 = sí, regla vigente; 0 = se permite y el negocio le debe la diferencia al repartidor: requiere cobros con tarjeta/depósito)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.delivery_pricing(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb)
 RETURNS TABLE(delivery_cost numeric, driver_fee numeric, free_shipping boolean, sponsor text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  km numeric;
  fee numeric;
BEGIN
  IF p_fulfillment <> 'delivery' THEN
    RETURN QUERY SELECT 0::numeric, 0::numeric, false, NULL::text;
    RETURN;
  END IF;
  SELECT "deliveryCost" AS own_cost, delivery_mode, free_shipping_min, free_shipping_sponsor, location INTO biz
  FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;

  IF biz.delivery_mode = 'own' THEN
    fee := coalesce(biz.own_cost, 0);
  ELSE
    km := coalesce(public.geo_distance_km(biz.location, p_dest), 0);
    fee := round(public.platform_setting('delivery_base_fee')
                 + public.platform_setting('delivery_fee_per_km')
                   * greatest(km - public.platform_setting('delivery_included_km'), 0), 2);
  END IF;

  free_shipping := biz.free_shipping_min IS NOT NULL AND p_subtotal >= biz.free_shipping_min
    -- Opcion A: con repartidor independiente el subtotal debe cubrir su tarifa; si no, el envio se cobra normal.
    AND (biz.delivery_mode = 'own'
         OR public.platform_setting('delivery_free_requires_fee_cover') = 0
         OR p_subtotal >= fee);
  delivery_cost := CASE WHEN free_shipping THEN 0 ELSE fee END;
  -- Con repartidor propio el sueldo es del negocio: nada que reservar para un independiente.
  driver_fee := CASE WHEN biz.delivery_mode = 'own' THEN 0 ELSE fee END;
  sponsor := CASE
    WHEN NOT free_shipping THEN NULL
    WHEN biz.free_shipping_sponsor = 'coco' AND biz.delivery_mode <> 'own'
         AND public.platform_setting('coco_sponsor_enabled') > 0 THEN 'coco'
    ELSE 'business' END;
  RETURN NEXT;
END $function$
;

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


-- ======================================================================
-- L-01: swap_sections_position con search_path fijo y sin acceso anonimo
-- ======================================================================

CREATE OR REPLACE FUNCTION public.swap_sections_position(current_id uuid, current_pos integer, target_id uuid, target_pos integer)
  RETURNS void LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  UPDATE public.sections SET position = target_pos WHERE id = current_id;
  UPDATE public.sections SET position = current_pos WHERE id = target_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.swap_sections_position(uuid, integer, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.swap_sections_position(uuid, integer, uuid, integer) TO authenticated;


-- ======================================================================
-- L-02: el dueño no asigna un pedido a un repartidor en pausa
-- ======================================================================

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
     OR NEW.pin_released_at IS DISTINCT FROM OLD.pin_released_at THEN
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


-- ======================================================================
-- L-04: la sancion de un reporte deja su motivo en el libro del negocio
-- ======================================================================

CREATE OR REPLACE FUNCTION public.admin_resolve_service_report(p_report uuid, p_upheld boolean, p_note text, p_sanction numeric DEFAULT 0, p_suspend boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  rep record;
  biz record;
  sanction numeric := coalesce(p_sanction, 0);
BEGIN
  IF sanction < 0 THEN
    RAISE EXCEPTION 'La sanción no puede ser negativa';
  END IF;
  IF NOT p_upheld AND (sanction > 0 OR p_suspend) THEN
    RAISE EXCEPTION 'Solo se sanciona o suspende cuando el reporte procede';
  END IF;
  SELECT * INTO rep FROM public.service_reports WHERE id = p_report AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya resuelto';
  END IF;
  UPDATE public.service_reports
  SET status = CASE WHEN p_upheld THEN 'upheld' ELSE 'dismissed' END,
      admin_note = nullif(btrim(coalesce(p_note, '')), ''), sanction_amount = sanction, resolved_at = now()
  WHERE id = p_report;

  SELECT "ownerId", name INTO biz FROM public.businesses WHERE id = rep.business_id;
  IF sanction > 0 THEN
    PERFORM public.ledger_add(rep.business_id, rep.order_id, 'charge', sanction,
      'Sanción por reporte de reembolso' || coalesce(': ' || left(nullif(btrim(coalesce(p_note, '')), ''), 150), ''));
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  IF p_suspend THEN
    UPDATE public.businesses SET status = 'suspended' WHERE id = rep.business_id;
  END IF;
  PERFORM set_config('coco.business_admin', 'off', true);

  PERFORM public.send_push(
    ARRAY[rep.client_id],
    'Tu reporte fue revisado',
    CASE WHEN p_upheld THEN 'Le dimos la razón a tu reporte y tomamos medidas con el negocio.'
      ELSE 'Revisamos tu reporte y no encontramos una falta del negocio.' END,
    jsonb_build_object('type', 'report_resolved', 'orderId', rep.order_id)
  );
  PERFORM public.send_push(
    ARRAY[biz."ownerId"],
    'Reporte resuelto',
    CASE WHEN p_upheld THEN 'Un reporte de reembolso procedió'
        || CASE WHEN sanction > 0 THEN ' y se te cargó una sanción de $' || to_char(sanction, 'FM999999990.00') ELSE '' END
        || CASE WHEN p_suspend THEN '; tu negocio quedó suspendido' ELSE '' END || '.'
      ELSE 'Un reporte de reembolso se desestimó.' END,
    jsonb_build_object('type', 'service_report', 'orderId', rep.order_id)
  );
END $function$
;


-- ======================================================================
-- L-05: el tope semanal del patrocinio corta en la zona del negocio
-- ======================================================================

CREATE OR REPLACE FUNCTION public.orders_settle_delivered()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  fee numeric;
  cap numeric;
  used numeric;
  credit numeric := 0;
BEGIN
  fee := public.business_fee(NEW.subtotal);
  NEW.platform_fee := fee;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cuota por pedido');

  -- Envio gratis de Coco: solo cuando lo llevo un independiente (con repartidor propio no hay que reembolsar).
  IF NEW.fulfillment = 'delivery' AND NEW.free_shipping AND NEW.shipping_sponsor = 'coco'
     AND NEW.driver_type = 'independent' AND NEW.driver_fee > 0 THEN
    cap := public.platform_setting('coco_sponsor_weekly_cap');
    SELECT coalesce(-sum(amount), 0) INTO used
    FROM public.business_ledger
    WHERE business_id = NEW.business_id AND kind = 'free_shipping_credit'
      AND created_at >= date_trunc('week', now() AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City')) AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City');
    credit := CASE WHEN cap = 0 THEN NEW.driver_fee ELSE least(NEW.driver_fee, greatest(cap - used, 0)) END;
    IF credit > 0 THEN
      NEW.shipping_credit := credit;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'free_shipping_credit', -credit, 'Envío gratis patrocinado por Coco');
    END IF;
  END IF;
  RETURN NEW;
END $function$
;


-- ======================================================================
-- L-06: service_unconfirmed_days es entero (el 1.5 se leia como 2)
-- ======================================================================

UPDATE public.platform_settings SET value = 2 WHERE key = 'service_unconfirmed_days';


-- ======================================================================
-- L-08: reactivar un negocio no dice "aprobado"
-- ======================================================================

CREATE OR REPLACE FUNCTION public.admin_set_business_status(p_business_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz public.businesses;
  prev text;
BEGIN
  IF p_status NOT IN ('active', 'suspended', 'inactive') THEN
    RAISE EXCEPTION 'Estado no válido: usa active, suspended o inactive';
  END IF;
  SELECT status INTO prev FROM public.businesses WHERE id = p_business_id;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET status = p_status WHERE id = p_business_id RETURNING * INTO biz;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.send_push(
    ARRAY[biz."ownerId"],
    CASE p_status
      WHEN 'active' THEN CASE WHEN prev = 'pending_approval' THEN 'Negocio aprobado' ELSE 'Negocio reactivado' END
      WHEN 'suspended' THEN 'Negocio suspendido' ELSE 'Negocio desactivado' END,
    CASE p_status WHEN 'active' THEN biz.name || CASE WHEN prev = 'pending_approval' THEN ' ya puede recibir pedidos.' ELSE ' volvió a recibir pedidos.' END
      ELSE biz.name || ' dejó de recibir pedidos. Contacta a soporte.' END,
    jsonb_build_object('type', 'business_status')
  );
END $function$
;


-- ======================================================================
-- L-09: el monto de un pago se valida con mensaje en español
-- ======================================================================

CREATE OR REPLACE FUNCTION public.admin_register_business_payment(p_business uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0';
  END IF;
  IF p_amount > 1000000 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'El monto debe ser de hasta $1,000,000 con máximo 2 decimales';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business) THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.ledger_add(p_business, NULL, 'payment', -p_amount, 'Pago registrado');
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET "lastPaymentDate" = now() WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
END $function$
;


-- ======================================================================
-- L-10: un negocio pendiente de aprobacion no abre nunca (ni con horario automatico)
-- ======================================================================

CREATE OR REPLACE FUNCTION public.businesses_sync_open()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW."autoSchedule" AND NEW.status = 'active' THEN
    NEW."isOpen" := public.within_opening_hours(NEW."openingHours", NEW.timezone);
  END IF;
  RETURN NEW;
END $function$
;


-- ======================================================================
-- L-12: precios no negativos y largos de texto iguales a los de las apps
-- ======================================================================

ALTER TABLE public.products
  ADD CONSTRAINT products_price_nonneg_check CHECK (price >= 0),
  ADD CONSTRAINT products_name_len_check CHECK (char_length(name) BETWEEN 1 AND 100),
  ADD CONSTRAINT products_description_len_check CHECK (description IS NULL OR char_length(description) <= 500);
ALTER TABLE public.modifier_options
  ADD CONSTRAINT modifier_options_extra_price_nonneg_check CHECK (extra_price >= 0),
  ADD CONSTRAINT modifier_options_name_len_check CHECK (char_length(name) BETWEEN 1 AND 100);
ALTER TABLE public.modifier_groups
  ADD CONSTRAINT modifier_groups_name_len_check CHECK (char_length(name) BETWEEN 1 AND 100),
  ADD CONSTRAINT modifier_groups_internal_name_len_check CHECK (internal_name IS NULL OR char_length(internal_name) <= 100);
ALTER TABLE public.sections
  ADD CONSTRAINT sections_name_len_check CHECK (char_length(name) BETWEEN 1 AND 60),
  ADD CONSTRAINT sections_description_len_check CHECK (description IS NULL OR char_length(description) <= 200);
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_name_len_check CHECK (char_length(name) BETWEEN 1 AND 80),
  ADD CONSTRAINT businesses_description_len_check CHECK (description IS NULL OR char_length(description) <= 500);
