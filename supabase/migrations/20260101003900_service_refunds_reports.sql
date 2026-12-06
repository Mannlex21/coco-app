-- Cancelacion de citas por el cliente, devolucion del apartado, reportes y avisos al negocio.
--
--   * El cliente cancela con client_cancel_service. Si cancela con al menos N dias de
--     anticipacion recupera su apartado; con menos, lo pierde y el negocio lo conserva (la
--     plataforma cobra entonces su comision completa). N = el menor entre lo que fija el
--     negocio (businesses.deposit_refund_days) y el maximo que permite el administrador
--     (service_refund_max_days): el administrador garantiza al cliente esa anticipacion.
--   * Si cancela el negocio y el apartado ya estaba pagado, tambien debe devolverlo.
--   * Devolver = transferir al cliente y subir el comprobante (business_confirm_refund). El
--     cliente puede reportar si el reembolso no llega o el negocio no lo hace: pasadas
--     service_refund_report_hours horas de la cancelacion (o cuando ya se marco como devuelto).
--   * El administrador revisa el reporte y puede sancionar (cargo al adeudo) y/o suspender
--     al negocio: admin_open_service_reports / admin_resolve_service_report.
--   * Avisos al negocio: citas sin confirmar (antes de la suspension y al suspenderse),
--     reembolsos pendientes y reportes; al cliente: reembolso hecho y reporte resuelto.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS deposit_refund_days integer NOT NULL DEFAULT 1
    CONSTRAINT businesses_deposit_refund_days_check CHECK (deposit_refund_days BETWEEN 0 AND 30);
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS deposit_refund text
    CONSTRAINT orders_deposit_refund_check CHECK (deposit_refund IN ('pending', 'refunded', 'forfeited')),
  ADD COLUMN IF NOT EXISTS deposit_refund_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS deposit_refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_evidence_url text;

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('service_refund_max_days',     2,  'Días de anticipación máximos que un negocio puede exigir para devolver el apartado al cliente'),
  ('service_refund_report_hours', 48, 'Horas que tiene el negocio para devolver el apartado antes de que el cliente pueda reportarlo')
ON CONFLICT (key) DO NOTHING;

-- ¿El cliente recupera su apartado si cancela ahora una cita de esa hora?
CREATE OR REPLACE FUNCTION public.service_deposit_refundable(p_business uuid, p_at timestamptz) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT coalesce(
    p_at IS NOT NULL AND p_at - now() >= make_interval(
      days => least(b.deposit_refund_days, public.platform_setting('service_refund_max_days')::int)),
    false)
  FROM public.businesses b WHERE b.id = p_business
$$;
REVOKE ALL ON FUNCTION public.service_deposit_refundable(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- Reportes de reembolso (solo se crean y resuelven con funciones).
CREATE TABLE IF NOT EXISTS public.service_reports (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  client_id       uuid NOT NULL,
  business_id     uuid NOT NULL,
  reason          text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  admin_note      text,
  sanction_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (sanction_amount >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_reports_one_open_idx ON public.service_reports (order_id) WHERE status = 'open';
ALTER TABLE public.service_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_reports_select ON public.service_reports;
CREATE POLICY service_reports_select ON public.service_reports FOR SELECT TO authenticated
  USING (client_id = auth.uid() OR public.is_business_owner(business_id));

-- Cancelacion de la cita por el cliente. Devuelve 'pending' (debe reembolsarse), 'forfeited'
-- (pierde el apartado) o 'none' (no habia apartado pagado).
CREATE OR REPLACE FUNCTION public.client_cancel_service(p_order_id uuid, p_reason text DEFAULT NULL) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  res text;
BEGIN
  SELECT id, client_id, status, fulfillment, scheduled_for INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status NOT IN ('pending', 'accepted') OR ord.scheduled_for <= now() THEN
    RAISE EXCEPTION 'Esta cita ya no se puede cancelar';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'client',
      cancellation_reason = coalesce(nullif(left(btrim(coalesce(p_reason, '')), 200), ''), 'El cliente canceló su cita')
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  SELECT deposit_refund INTO res FROM public.orders WHERE id = p_order_id;
  RETURN coalesce(res, 'none');
END $$;
REVOKE ALL ON FUNCTION public.client_cancel_service(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_cancel_service(uuid, text) TO authenticated;

-- El negocio marca el apartado como devuelto y sube el comprobante de la transferencia.
CREATE OR REPLACE FUNCTION public.business_confirm_refund(p_order_id uuid, p_evidence_url text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, deposit_amount, deposit_refund INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.deposit_refund IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Esta cita no tiene un reembolso pendiente';
  END IF;
  IF p_evidence_url IS NULL OR btrim(p_evidence_url) = '' OR char_length(p_evidence_url) > 500 THEN
    RAISE EXCEPTION 'Sube el comprobante de la transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET deposit_refund = 'refunded', deposit_refunded_at = now(), refund_evidence_url = btrim(p_evidence_url)
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Apartado reembolsado',
    'El negocio te devolvió $' || to_char(ord.deposit_amount, 'FM999999990.00') || '. Si no lo recibes, puedes reportarlo.',
    jsonb_build_object('type', 'refund_done', 'orderId', ord.id)
  );
END $$;
REVOKE ALL ON FUNCTION public.business_confirm_refund(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_confirm_refund(uuid, text) TO authenticated;

-- El cliente reporta que no le llego su reembolso o que el negocio no quiere devolverlo.
CREATE OR REPLACE FUNCTION public.client_report_service(p_order_id uuid, p_reason text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  owner_id uuid;
  rid uuid;
BEGIN
  SELECT id, client_id, business_id, fulfillment, status, deposit_refund, deposit_refund_due_at, client_name INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'cancelled' OR ord.deposit_refund NOT IN ('pending', 'refunded') THEN
    RAISE EXCEPTION 'Esta cita no tiene un reembolso que reportar';
  END IF;
  IF ord.deposit_refund = 'pending' AND ord.deposit_refund_due_at > now() THEN
    RAISE EXCEPTION 'El negocio aún tiene tiempo para devolver tu apartado';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'Cuéntanos qué pasó (mínimo 10 caracteres)';
  END IF;
  IF EXISTS (SELECT 1 FROM public.service_reports WHERE order_id = p_order_id AND status = 'open') THEN
    RAISE EXCEPTION 'Ya tienes un reporte abierto de esta cita';
  END IF;
  INSERT INTO public.service_reports (order_id, client_id, business_id, reason)
  VALUES (p_order_id, ord.client_id, ord.business_id, left(btrim(p_reason), 500))
  RETURNING id INTO rid;
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = ord.business_id;
  PERFORM public.send_push(
    ARRAY[owner_id],
    'Reporte de un cliente',
    coalesce(ord.client_name, 'Un cliente') || ' reportó que no recibió la devolución de su apartado. Atiéndelo para evitar sanciones.',
    jsonb_build_object('type', 'service_report', 'orderId', ord.id)
  );
  RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.client_report_service(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_report_service(uuid, text) TO authenticated;

-- Reportes abiertos para el administrador.
--   select * from public.admin_open_service_reports();
CREATE OR REPLACE FUNCTION public.admin_open_service_reports()
  RETURNS TABLE (report_id uuid, order_id uuid, business_id uuid, business_name text, client_name text,
                 client_phone text, deposit_amount numeric, deposit_refund text, refund_evidence_url text,
                 reason text, created_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT r.id, r.order_id, r.business_id, b.name, o.client_name, o.client_phone, o.deposit_amount,
         o.deposit_refund, o.refund_evidence_url, r.reason, r.created_at
  FROM public.service_reports r
  JOIN public.orders o ON o.id = r.order_id
  JOIN public.businesses b ON b.id = r.business_id
  WHERE r.status = 'open'
  ORDER BY r.created_at
$$;
REVOKE ALL ON FUNCTION public.admin_open_service_reports() FROM PUBLIC, anon, authenticated;

-- Resuelve un reporte. p_upheld = true le da la razon al cliente; con p_sanction (MXN) se suma
-- al adeudo del negocio y con p_suspend el negocio queda suspendido.
--   select public.admin_resolve_service_report('<id>', true, 'No presentó comprobante', 200, true);
CREATE OR REPLACE FUNCTION public.admin_resolve_service_report(
  p_report uuid, p_upheld boolean, p_note text, p_sanction numeric DEFAULT 0, p_suspend boolean DEFAULT false
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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
  PERFORM set_config('coco.business_admin', 'on', true);
  IF sanction > 0 THEN
    UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + sanction WHERE id = rep.business_id;
  END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.admin_resolve_service_report(uuid, boolean, text, numeric, boolean) FROM PUBLIC, anon, authenticated;

-- Comision / cargo por cancelacion / devolucion del apartado al cerrarse la cita.
CREATE OR REPLACE FUNCTION public.orders_service_commission() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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
    IF NEW.deposit_paid_at IS NOT NULL THEN
      IF public.service_deposit_refundable(NEW.business_id, NEW.scheduled_for) THEN
        refund := 'pending';
      ELSE
        -- Cancelo tarde: el negocio conserva el apartado y la plataforma su comision.
        refund := 'forfeited';
        fee := public.service_commission(NEW.deposit_amount);
      END IF;
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'business' THEN
    IF NEW.deposit_paid_at IS NOT NULL THEN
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
END $$;
REVOKE ALL ON FUNCTION public.orders_service_commission() FROM PUBLIC, anon, authenticated;

-- Citas sin confirmar: aviso en cada falta y suspension al llegar al limite.
CREATE OR REPLACE FUNCTION public.orders_unconfirmed_strike() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  lim integer := public.platform_setting('service_unconfirmed_limit')::integer;
  misses integer;
  biz record;
BEGIN
  IF lim <= 0 THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO misses
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.business_id = NEW.business_id AND o.fulfillment = 'service'
    AND o.status = 'cancelled' AND o.cancelled_by = 'system' AND o.accepted_at IS NULL
    AND o.cancellation_reason = 'El negocio no respondió a tiempo'
    AND o.updated_at > now() - make_interval(days => public.platform_setting('service_unconfirmed_days')::int)
    AND o.updated_at > coalesce(b.service_strikes_from, '-infinity');
  IF misses >= lim THEN
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET status = 'suspended' WHERE id = NEW.business_id AND status = 'active'
    RETURNING "ownerId", name INTO biz;
    PERFORM set_config('coco.business_admin', 'off', true);
    IF FOUND THEN
      PERFORM public.send_push(
        ARRAY[biz."ownerId"],
        'Negocio suspendido',
        biz.name || ' se suspendió por dejar vencer ' || misses || ' citas sin confirmar. Contacta a soporte.',
        jsonb_build_object('type', 'business_status')
      );
    END IF;
  ELSE
    SELECT "ownerId", name INTO biz FROM public.businesses WHERE id = NEW.business_id;
    PERFORM public.send_push(
      ARRAY[biz."ownerId"],
      'Cita sin confirmar',
      'Van ' || misses || ' de ' || lim || ' citas vencidas sin confirmar. Al llegar a ' || lim || ' tu negocio se suspende.',
      jsonb_build_object('type', 'strike_warning', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_unconfirmed_strike() FROM PUBLIC, anon, authenticated;

-- Reactivar un negocio suspendido avisa al dueno y reinicia el conteo de citas sin confirmar.
CREATE OR REPLACE FUNCTION public.admin_reinstate_business(p_business uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
BEGIN
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET status = 'active', service_strikes_from = now() WHERE id = p_business
  RETURNING "ownerId", name INTO biz;
  PERFORM set_config('coco.business_admin', 'off', true);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.send_push(
    ARRAY[biz."ownerId"], 'Negocio reactivado', biz.name || ' ya puede recibir pedidos.',
    jsonb_build_object('type', 'business_status')
  );
END $$;
REVOKE ALL ON FUNCTION public.admin_reinstate_business(uuid) FROM PUBLIC, anon, authenticated;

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


NOTIFY pgrst, 'reload schema';
