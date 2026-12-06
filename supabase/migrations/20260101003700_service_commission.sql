-- Comision de la plataforma por las citas (su ingreso en los servicios).
--
--   * El negocio cobra el apartado por transferencia directa; la plataforma se queda con una
--     comision sobre ese apartado: un monto fijo (service_commission_fixed > 0) o un porcentaje
--     (service_commission_percent), nunca mas que el propio apartado. Ambos los fija el
--     administrador: select public.admin_set_setting('service_commission_percent', 12);
--   * La comision se devenga cuando el apartado se gano: la cita se realiza (delivered) o el
--     cliente no asiste (no_show) y el apartado estaba confirmado como recibido. Una cita
--     cancelada de otra forma devuelve el apartado y no genera comision. Se guarda en
--     orders.platform_fee y se suma a businesses.weeklyDebt (lo que el negocio liquida por SPEI).
--   * service_min_deposit: apartado minimo que debe fijar un negocio para recibir citas
--     (0 = sin minimo); sin el, el negocio no ofrece horarios ni se pueden agendar citas.
--   * admin_service_revenue y admin_register_business_payment son para el administrador (SQL).

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('service_commission_percent', 10, 'Comisión (%) sobre el apartado de una cita; se usa si no hay monto fijo'),
  ('service_commission_fixed',   0,  'Comisión fija (MXN) por cita con apartado; si es mayor que 0 sustituye al porcentaje'),
  ('service_min_deposit',        0,  'Apartado mínimo (MXN) que debe fijar un negocio para recibir citas (0 = sin mínimo)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.service_commission(p_deposit numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN p_deposit IS NULL OR p_deposit <= 0 THEN 0
    WHEN public.platform_setting('service_commission_fixed') > 0
      THEN least(public.platform_setting('service_commission_fixed'), p_deposit)
    ELSE round(p_deposit * least(public.platform_setting('service_commission_percent'), 100) / 100, 2)
  END
$$;
REVOKE ALL ON FUNCTION public.service_commission(numeric) FROM PUBLIC, anon, authenticated;

-- Devenga la comision cuando el apartado se gana (cita realizada o inasistencia).
CREATE OR REPLACE FUNCTION public.orders_service_commission() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
BEGIN
  IF NEW.deposit_paid_at IS NULL OR OLD.platform_fee > 0 THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'delivered' OR (NEW.status = 'cancelled' AND NEW.no_show) THEN
    fee := public.service_commission(NEW.deposit_amount);
    IF fee > 0 THEN
      NEW.platform_fee := fee;
      PERFORM set_config('coco.business_admin', 'on', true);
      UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + fee WHERE id = NEW.business_id;
      PERFORM set_config('coco.business_admin', 'off', true);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_service_commission() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_service_commission ON public.orders;
CREATE TRIGGER orders_service_commission BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.fulfillment = 'service')
  EXECUTE FUNCTION public.orders_service_commission();

-- Ingresos por citas de un periodo, por negocio.
--   select * from public.admin_service_revenue('2026-12-01', '2026-12-31');
CREATE OR REPLACE FUNCTION public.admin_service_revenue(p_from date, p_to date)
  RETURNS TABLE (business_id uuid, business_name text, appointments integer, deposits numeric, commission numeric)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.business_id, b.name, count(*)::integer, sum(o.deposit_amount), sum(o.platform_fee)
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.fulfillment = 'service' AND o.platform_fee > 0
    AND coalesce(o.delivered_at, o.updated_at)::date BETWEEN p_from AND p_to
  GROUP BY o.business_id, b.name
  ORDER BY sum(o.platform_fee) DESC
$$;
REVOKE ALL ON FUNCTION public.admin_service_revenue(date, date) FROM PUBLIC, anon, authenticated;

-- Registra que un negocio liquido (total o parcialmente) su adeudo por SPEI.
--   select public.admin_register_business_payment('<id del negocio>', 350);
CREATE OR REPLACE FUNCTION public.admin_register_business_payment(p_business uuid, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses
  SET "weeklyDebt" = greatest(coalesce("weeklyDebt", 0) - p_amount, 0), "lastPaymentDate" = now()
  WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_register_business_payment(uuid, numeric) FROM PUBLIC, anon, authenticated;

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
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone, deposit_amount, deposit_hold_minutes, service_slot_minutes INTO biz FROM public.businesses WHERE id = NEW.business_id;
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
  NEW.deposit_due_at := NULL;
  IF NEW.fulfillment <> 'service' THEN
    NEW.duration_minutes := NULL;
    NEW.total_is_estimate := false;
  END IF;

  IF NEW.fulfillment = 'service' THEN
    IF biz.deposit_amount < public.platform_setting('service_min_deposit') THEN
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

CREATE OR REPLACE FUNCTION public.service_free_slots(p_business uuid, p_day date, p_duration integer DEFAULT NULL)
  RETURNS SETOF timestamptz
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  b record;
  e jsonb;
  step interval;
  dur interval;
  slot timestamptz;
  open_t time;
  close_t time;
  dow integer := extract(dow FROM p_day)::integer;
BEGIN
  SELECT timezone, service_slot_minutes, fulfillment_modes, coalesce("openingHours", '[]'::jsonb) AS hours,
         deposit_amount
  INTO b FROM public.businesses
  WHERE id = p_business AND status NOT IN ('suspended', 'inactive');
  IF NOT FOUND OR NOT 'service' = ANY (b.fulfillment_modes)
     OR b.deposit_amount < public.platform_setting('service_min_deposit') THEN
    RETURN;
  END IF;
  step := make_interval(mins => b.service_slot_minutes);
  dur := make_interval(mins => coalesce(p_duration, b.service_slot_minutes));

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
      close_t := time '24:00';
    END IF;
    slot := (p_day + open_t) AT TIME ZONE b.timezone;
    WHILE slot + dur <= (p_day + close_t) AT TIME ZONE b.timezone LOOP
      IF slot > now() + interval '30 minutes' AND slot <= now() + interval '60 days'
         AND public.service_slot_free(p_business, slot, NULL, p_duration) THEN
        RETURN NEXT slot;
      END IF;
      slot := slot + step;
    END LOOP;
  END LOOP;
END $$;


NOTIFY pgrst, 'reload schema';
