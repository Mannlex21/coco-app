-- Monetizacion, etapa 1: cuota por cita, periodo gratis de apertura y promociones.
-- Antes de la fecha de apertura (o sin fecha fijada) no se cobra comision.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('fee_service_fixed',          8,  'Cuota (MXN) por cita realizada que paga el negocio'),
  ('launch_free_months',         3,  'Meses sin comisión desde la apertura o desde la aprobación'),
  ('service_late_cancel_hours',  24, 'Horas antes de la cita: si el negocio cancela después, paga la cuota')
ON CONFLICT (key) DO NOTHING;

-- Fecha de apertura (una sola fila). NULL = la plataforma aun no abre.
CREATE TABLE IF NOT EXISTS public.fee_config (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  launch_date date
);
INSERT INTO public.fee_config (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.fee_config ENABLE ROW LEVEL SECURITY; -- sin politicas: solo por funciones

ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS approved_at timestamptz;
UPDATE public.businesses SET approved_at = coalesce("createdAt", now()) WHERE approved_at IS NULL AND status <> 'pending_approval';
UPDATE public.user_roles SET approved_at = now() WHERE approved_at IS NULL AND role = 'driver' AND approval = 'approved';

-- La fecha de aprobacion la pone la base; nadie la puede adelantar ni atrasar desde la app.
CREATE OR REPLACE FUNCTION public.businesses_set_approved_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.approved_at := OLD.approved_at;
  ELSE
    NEW.approved_at := NULL;
  END IF;
  IF NEW.approved_at IS NULL AND NEW.status = 'active' THEN
    NEW.approved_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS businesses_zz_approved_at ON public.businesses;
CREATE TRIGGER businesses_zz_approved_at BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_set_approved_at();

CREATE OR REPLACE FUNCTION public.user_roles_set_approved_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.approved_at := OLD.approved_at;
  ELSE
    NEW.approved_at := NULL;
  END IF;
  IF NEW.approved_at IS NULL AND NEW.role = 'driver' AND NEW.approval = 'approved' THEN
    NEW.approved_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS user_roles_zz_approved_at ON public.user_roles;
CREATE TRIGGER user_roles_zz_approved_at BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.user_roles_set_approved_at();

-- Promociones: porcentaje de descuento sobre la comision durante un periodo. No se suman.
CREATE TABLE IF NOT EXISTS public.fee_promotions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience    text NOT NULL CHECK (audience IN ('business', 'driver', 'all')),
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid REFERENCES public.users(id) ON DELETE CASCADE,
  percent     integer NOT NULL CHECK (percent BETWEEN 1 AND 100),
  starts_at   timestamptz NOT NULL DEFAULT now(),
  ends_at     timestamptz NOT NULL,
  note        text CHECK (note IS NULL OR char_length(note) <= 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (business_id IS NULL OR audience = 'business'),
  CHECK (driver_id IS NULL OR audience = 'driver')
);
ALTER TABLE public.fee_promotions ENABLE ROW LEVEL SECURITY; -- sin politicas: solo por funciones

-- Ofertas vigentes de un negocio (p_business) o repartidor (p_driver), la mejor primero.
-- ends_at NULL = hasta la apertura, sin fecha todavia.
CREATE OR REPLACE FUNCTION public.fee_offers(p_business uuid, p_driver uuid)
  RETURNS TABLE (percent integer, ends_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH launch AS (
    SELECT (launch_date::timestamp AT TIME ZONE 'America/Mexico_City') AS at FROM public.fee_config
  ), approved AS (
    SELECT CASE WHEN p_business IS NOT NULL
      THEN (SELECT b.approved_at FROM public.businesses b WHERE b.id = p_business)
      ELSE (SELECT r.approved_at FROM public.user_roles r WHERE r.user_id = p_driver AND r.role = 'driver')
    END AS at
  ), welcome AS (
    SELECT CASE
      WHEN l.at IS NULL THEN NULL
      WHEN now() < l.at THEN l.at
      ELSE greatest(l.at, coalesce(a.at, now())) + make_interval(months => public.platform_setting('launch_free_months')::int)
    END AS until, l.at AS launch_at
    FROM launch l, approved a
  )
  SELECT o.percent, o.ends_at FROM (
    SELECT 100 AS percent, w.until AS ends_at FROM welcome w WHERE w.launch_at IS NULL OR now() < w.until
    UNION ALL
    SELECT p.percent, p.ends_at FROM public.fee_promotions p
    WHERE now() >= p.starts_at AND now() < p.ends_at
      AND CASE WHEN p_business IS NOT NULL
        THEN p.audience IN ('business', 'all') AND (p.business_id IS NULL OR p.business_id = p_business)
        ELSE p.audience IN ('driver', 'all') AND (p.driver_id IS NULL OR p.driver_id = p_driver)
      END
  ) o
  ORDER BY o.percent DESC, o.ends_at DESC NULLS FIRST
$$;
REVOKE ALL ON FUNCTION public.fee_offers(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fee_after_offers(p_fee numeric, p_business uuid, p_driver uuid) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT round(p_fee * (100 - coalesce((SELECT max(percent) FROM public.fee_offers(p_business, p_driver)), 0)) / 100, 2)
$$;
REVOKE ALL ON FUNCTION public.fee_after_offers(numeric, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.service_fee(p_business uuid) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT public.fee_after_offers(public.platform_setting('fee_service_fixed'), p_business, NULL) $$;
REVOKE ALL ON FUNCTION public.service_fee(uuid) FROM PUBLIC, anon, authenticated;

-- La mejor oferta vigente del negocio, para el aviso de app-business.
CREATE OR REPLACE FUNCTION public.business_fee_offer(p_business uuid)
  RETURNS TABLE (percent integer, ends_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT (public.is_business_owner(p_business) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  RETURN QUERY SELECT f.percent, f.ends_at FROM public.fee_offers(p_business, NULL) f LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION public.business_fee_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_fee_offer(uuid) TO authenticated;

-- ---------- Administracion ----------
CREATE OR REPLACE FUNCTION public.app_admin_launch_date() RETURNS date
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT launch_date FROM public.fee_config);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_launch_date(p_date date) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.fee_config SET launch_date = p_date WHERE id;
  PERFORM public.admin_log('launch_date', 'setting', 'launch_date', jsonb_build_object('to', p_date));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_promotions()
  RETURNS TABLE (id uuid, audience text, business_id uuid, driver_id uuid, target_name text,
                 percent integer, starts_at timestamptz, ends_at timestamptz, note text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT p.id, p.audience, p.business_id, p.driver_id, coalesce(b.name, u.name, u.email)::text,
         p.percent, p.starts_at, p.ends_at, p.note
  FROM public.fee_promotions p
  LEFT JOIN public.businesses b ON b.id = p.business_id
  LEFT JOIN public.users u ON u.id = p.driver_id
  WHERE p.ends_at > now()
  ORDER BY p.starts_at DESC
  LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_create_promotion(
  p_audience text, p_percent integer, p_days integer,
  p_business_id uuid DEFAULT NULL, p_driver_id uuid DEFAULT NULL, p_note text DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pid uuid;
BEGIN
  PERFORM public.assert_admin();
  IF p_percent IS NULL OR p_percent NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'El descuento debe estar entre 1 y 100';
  END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 365 THEN
    RAISE EXCEPTION 'Los días deben estar entre 1 y 365';
  END IF;
  INSERT INTO public.fee_promotions (audience, business_id, driver_id, percent, ends_at, note)
  VALUES (p_audience, p_business_id, p_driver_id, p_percent, now() + make_interval(days => p_days),
          nullif(left(btrim(coalesce(p_note, '')), 200), ''))
  RETURNING id INTO pid;
  PERFORM public.admin_log('promotion_created', 'promotion', pid::text,
    jsonb_build_object('audience', p_audience, 'percent', p_percent, 'days', p_days,
                       'business', p_business_id, 'driver', p_driver_id));
  RETURN pid;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_end_promotion(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  DELETE FROM public.fee_promotions WHERE id = p_id AND starts_at >= now();
  UPDATE public.fee_promotions SET ends_at = now() WHERE id = p_id AND ends_at > now() AND starts_at < now();
  PERFORM public.admin_log('promotion_ended', 'promotion', p_id::text);
END $$;

REVOKE ALL ON FUNCTION public.app_admin_launch_date() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_launch_date() TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_set_launch_date(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_launch_date(date) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_promotions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_promotions() TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_create_promotion(text, integer, integer, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_create_promotion(text, integer, integer, uuid, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_end_promotion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_end_promotion(uuid) TO authenticated;

-- Pedidos entregados o recogidos: la cuota de siempre, con la oferta vigente.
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
  agreed numeric := NEW.driver_fee - NEW.driver_fee_extra;
  credit numeric := 0;
BEGIN
  fee := public.fee_after_offers(public.business_fee(NEW.subtotal), NEW.business_id, NULL);
  NEW.platform_fee := fee;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cuota por pedido');

  -- Envio gratis de Coco: solo cuando lo llevo un independiente (con repartidor propio no hay que reembolsar).
  IF NEW.fulfillment = 'delivery' AND NEW.free_shipping AND NEW.shipping_sponsor = 'coco'
     AND NEW.driver_type = 'independent' AND agreed > 0 THEN
    cap := public.platform_setting('coco_sponsor_weekly_cap');
    SELECT coalesce(-sum(amount), 0) INTO used
    FROM public.business_ledger
    WHERE business_id = NEW.business_id AND kind = 'free_shipping_credit'
      AND created_at >= date_trunc('week', now() AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City')) AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City');
    credit := CASE WHEN cap = 0 THEN agreed ELSE least(agreed, greatest(cap - used, 0)) END;
    IF credit > 0 THEN
      NEW.shipping_credit := credit;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'free_shipping_credit', -credit, 'Envío gratis patrocinado por Coco');
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- Citas: cuota fija con o sin apartado.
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
      IF public.service_deposit_refundable(NEW.business_id, NEW.scheduled_for) THEN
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

-- El envio gratis patrocinado por Coco se conserva, apagado.
UPDATE public.platform_settings SET value = 0 WHERE key = 'coco_sponsor_enabled';

-- La comision anterior por citas (% del apartado y cargo por cancelacion) ya no se usa.
UPDATE public.platform_settings SET description = 'Sin uso desde la cuota fija por cita (' || key || ')'
WHERE key IN ('service_commission_percent', 'service_commission_fixed', 'service_commission_min',
              'service_cancel_fee_percent', 'service_cancel_grace_minutes');
