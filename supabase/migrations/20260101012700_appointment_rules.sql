-- Monetizacion, etapa 3: reglas de citas, cierre automatico a las 24 h y "¿lo recibiste?".

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('service_booking_grace_minutes', 60, 'Minutos tras apartar en que el cliente cancela sin perder el apartado (si faltan más de 2 h)'),
  ('service_no_show_minutes',       10, 'Tolerancia en minutos antes de poder marcar inasistencia'),
  ('service_late_cancel_limit',      3, 'Cancelaciones tardías del negocio en 30 días que lo suspenden (0 = nunca)'),
  ('order_auto_close_hours',        24, 'Horas tras las que un pedido o cita sin cerrar se da por hecho y se cobra (0 = nunca)')
ON CONFLICT (key) DO NOTHING;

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
    IF NEW.status = 'delivered' OR NEW.deposit_paid_at IS NOT NULL THEN
      fee := public.service_fee(NEW.business_id);
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'client' THEN
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      IF public.service_deposit_refundable(NEW.business_id, NEW.scheduled_for)
         -- Gracia: recien apartada y todavia faltan mas de 2 horas.
         OR (OLD.created_at > now() - make_interval(mins => public.platform_setting('service_booking_grace_minutes')::int)
             AND NEW.scheduled_for - now() > interval '2 hours') THEN
        refund := 'pending';
      ELSIF NEW.deposit_paid_at IS NOT NULL THEN
        -- Cancelo tarde: el negocio conserva el apartado y la plataforma su comision.
        refund := 'forfeited';
        fee := public.service_fee(NEW.business_id);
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
    -- Cancelar una cita ya confirmada con menos de 24 h de anticipacion paga la cuota.
    IF NEW.accepted_at IS NOT NULL
       AND now() > NEW.scheduled_for - make_interval(hours => public.platform_setting('service_late_cancel_hours')::int) THEN
      fee := public.service_fee(NEW.business_id);
    END IF;
  END IF;

  IF refund IS NOT NULL THEN
    NEW.deposit_refund := refund;
    IF refund = 'pending' THEN
      NEW.deposit_refund_due_at := now() + make_interval(hours => public.platform_setting('service_refund_report_hours')::int);
      SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = NEW.business_id;
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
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
END $function$;

-- Tolerancia de inasistencia.
CREATE OR REPLACE FUNCTION public.orders_no_show_tolerance() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  mins int := public.platform_setting('service_no_show_minutes')::int;
BEGIN
  IF NEW.scheduled_for + make_interval(mins => mins) > now() THEN
    RAISE EXCEPTION 'Espera % minutos después de la hora de la cita para marcar la inasistencia', mins;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_no_show_tolerance ON public.orders;
CREATE TRIGGER orders_no_show_tolerance BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (NEW.no_show AND OLD.no_show IS NOT TRUE AND NEW.fulfillment = 'service')
  EXECUTE FUNCTION public.orders_no_show_tolerance();

-- Negocio que cancela tarde citas confirmadas: aviso y, al llegar al limite en 30 dias, suspension.
CREATE OR REPLACE FUNCTION public.orders_late_cancel_strike() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  lim int := public.platform_setting('service_late_cancel_limit')::int;
  hrs int := public.platform_setting('service_late_cancel_hours')::int;
  n int;
  biz record;
BEGIN
  IF lim <= 0 THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO n FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.business_id = NEW.business_id AND o.fulfillment = 'service' AND o.status = 'cancelled'
    AND o.cancelled_by = 'business' AND o.no_show IS NOT TRUE AND o.accepted_at IS NOT NULL
    AND o.updated_at > o.scheduled_for - make_interval(hours => hrs)
    AND o.updated_at > now() - interval '30 days'
    AND o.updated_at > coalesce(b.service_strikes_from, '-infinity');
  IF n >= lim THEN
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET status = 'suspended' WHERE id = NEW.business_id AND status = 'active'
    RETURNING "ownerId", name INTO biz;
    PERFORM set_config('coco.business_admin', 'off', true);
    IF FOUND THEN
      PERFORM public.send_push(ARRAY[biz."ownerId"], 'Negocio suspendido',
        biz.name || ' se suspendió por cancelar ' || n || ' citas confirmadas con poca anticipación. Contacta a soporte.',
        jsonb_build_object('type', 'business_status'));
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_late_cancel_strike ON public.orders;
CREATE TRIGGER orders_late_cancel_strike AFTER UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status = 'accepted' AND NEW.status = 'cancelled' AND NEW.cancelled_by = 'business'
        AND NEW.fulfillment = 'service' AND NEW.no_show IS NOT TRUE)
  EXECUTE FUNCTION public.orders_late_cancel_strike();

-- ---------- Cierre automatico ----------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS auto_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_says_received_at timestamptz;

-- Un envio aceptado que nadie tomo no se cierra (no se hizo); el resto se da por hecho y se cobra.
CREATE OR REPLACE FUNCTION public.close_stale_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  hrs int := public.platform_setting('order_auto_close_hours')::int;
  r record;
  n int := 0;
BEGIN
  IF hrs <= 0 THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT o.id FROM public.orders o
    WHERE (o.fulfillment = 'service' AND o.status = 'accepted' AND o.scheduled_for < now() - make_interval(hours => hrs))
       OR (o.fulfillment <> 'service' AND o.accepted_at < now() - make_interval(hours => hrs)
           AND (o.status IN ('assigned', 'in_transit') OR (o.fulfillment = 'pickup' AND o.status = 'accepted')))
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
END $$;
REVOKE ALL ON FUNCTION public.close_stale_orders() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('close-stale-orders', '23 * * * *', 'select public.close_stale_orders()');

-- El cliente dice que si recibio un pedido que el negocio o repartidor cancelo: alerta al admin.
CREATE OR REPLACE FUNCTION public.client_confirm_received(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET client_says_received_at = now()
  WHERE id = p_order_id AND client_id = auth.uid() AND status = 'cancelled' AND cancelled_by IN ('business', 'driver')
    AND accepted_at IS NOT NULL AND client_says_received_at IS NULL AND created_at > now() - interval '7 days';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se puede registrar en este pedido';
  END IF;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_fee_alerts()
  RETURNS TABLE (order_id uuid, name text, kind text, total numeric, happened_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id, coalesce(b.name, u.name, 'Mandado')::text,
         CASE WHEN o.client_says_received_at IS NOT NULL THEN 'received_cancelled' ELSE 'auto_closed' END,
         o.total, coalesce(o.client_says_received_at, o.auto_closed_at)
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users u ON u.id = o.driver_id
  WHERE coalesce(o.client_says_received_at, o.auto_closed_at) > now() - interval '30 days'
  ORDER BY 5 DESC LIMIT 100;
END $$;

REVOKE ALL ON FUNCTION public.client_confirm_received(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_fee_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_confirm_received(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_fee_alerts() TO authenticated;

NOTIFY pgrst, 'reload schema';
