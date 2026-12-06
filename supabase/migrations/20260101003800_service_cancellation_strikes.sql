-- Cancelaciones tardias, citas sin confirmar y comision minima (todo lo fija el administrador).
--
--   * Cancelar una cita ya aceptada es gratis durante service_cancel_grace_minutes despues de
--     aceptarla. Pasado ese tiempo, si cancela el negocio (o el cliente con apartado pagado),
--     se cobra al negocio service_cancel_fee_percent % de la comision que la plataforma iba a
--     recibir (orders.platform_fee y businesses.weeklyDebt). Una cancelacion de una cita que
--     nunca se acepto, o del sistema por falta de pago del apartado, no cobra nada.
--   * Si un negocio deja vencer sin confirmar service_unconfirmed_limit citas en
--     service_unconfirmed_days dias, se suspende solo (0 = sin suspension). Al reactivarlo con
--     admin_reinstate_business las faltas anteriores dejan de contar.
--   * service_commission_min: comision minima por cita con apartado (sin pasar del apartado).

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS accepted_at timestamptz;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS service_strikes_from timestamptz;

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('service_commission_min',       0,  'Comisión mínima (MXN) por cita con apartado (sin pasar del apartado)'),
  ('service_cancel_fee_percent',   50, 'Porcentaje de la comisión que se cobra si se cancela una cita después del tiempo de gracia'),
  ('service_cancel_grace_minutes', 60, 'Minutos después de aceptar una cita en que cancelarla no tiene costo'),
  ('service_unconfirmed_limit',    3,  'Citas sin confirmar a tiempo que suspenden al negocio (0 = nunca suspender)'),
  ('service_unconfirmed_days',     30, 'Días que cuentan las citas sin confirmar para la suspensión')
ON CONFLICT (key) DO NOTHING;

-- Comision con minimo.
CREATE OR REPLACE FUNCTION public.service_commission(p_deposit numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN p_deposit IS NULL OR p_deposit <= 0 THEN 0
    ELSE least(
      p_deposit,
      greatest(
        public.platform_setting('service_commission_min'),
        CASE WHEN public.platform_setting('service_commission_fixed') > 0
          THEN public.platform_setting('service_commission_fixed')
          ELSE round(p_deposit * least(public.platform_setting('service_commission_percent'), 100) / 100, 2)
        END
      )
    )
  END
$$;
REVOKE ALL ON FUNCTION public.service_commission(numeric) FROM PUBLIC, anon, authenticated;

-- Momento en que se acepto el pedido; nadie lo cambia a mano.
CREATE OR REPLACE FUNCTION public.orders_set_accepted_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.accepted_at := OLD.accepted_at;
  END IF;
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' AND NEW.accepted_at IS NULL THEN
    NEW.accepted_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_set_accepted_at ON public.orders;
CREATE TRIGGER orders_set_accepted_at BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_set_accepted_at();

-- Devenga la comision (cita realizada o inasistencia) o el cargo por cancelacion tardia.
CREATE OR REPLACE FUNCTION public.orders_service_commission() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric := 0;
BEGIN
  IF OLD.platform_fee > 0 THEN
    RETURN NEW;
  END IF;
  IF NEW.deposit_paid_at IS NOT NULL AND (NEW.status = 'delivered' OR (NEW.status = 'cancelled' AND NEW.no_show)) THEN
    fee := public.service_commission(NEW.deposit_amount);
  ELSIF NEW.status = 'cancelled' AND NOT NEW.no_show
        AND NEW.cancelled_by IN ('business', 'client')
        AND (NEW.cancelled_by = 'business' OR NEW.deposit_paid_at IS NOT NULL)
        AND NEW.accepted_at IS NOT NULL
        AND now() > NEW.accepted_at + make_interval(mins => public.platform_setting('service_cancel_grace_minutes')::int) THEN
    fee := round(public.service_commission(NEW.deposit_amount) * least(public.platform_setting('service_cancel_fee_percent'), 100) / 100, 2);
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

-- Suspension por citas sin confirmar.
CREATE OR REPLACE FUNCTION public.orders_unconfirmed_strike() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  lim integer := public.platform_setting('service_unconfirmed_limit')::integer;
  misses integer;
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
    UPDATE public.businesses SET status = 'suspended' WHERE id = NEW.business_id AND status = 'active';
    PERFORM set_config('coco.business_admin', 'off', true);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_unconfirmed_strike() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_unconfirmed_strike ON public.orders;
CREATE TRIGGER orders_unconfirmed_strike AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'cancelled' AND NEW.cancelled_by = 'system'
                     AND NEW.fulfillment = 'service' AND NEW.business_id IS NOT NULL)
  EXECUTE FUNCTION public.orders_unconfirmed_strike();

-- Reactiva un negocio suspendido y reinicia su conteo de citas sin confirmar.
--   select public.admin_reinstate_business('<id del negocio>');
CREATE OR REPLACE FUNCTION public.admin_reinstate_business(p_business uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET status = 'active', service_strikes_from = now() WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_reinstate_business(uuid) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
