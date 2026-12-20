-- 1) Aceptar tarjeta es opcional por negocio y por repartidor.
-- 2) La comisión de Mercado Pago la paga completa quien cobra: Coco no absorbe nada.
-- 3) Mandados con tarjeta: solo la tarifa, cuando un repartidor lo toma; sin pago no puede iniciar.
--    El dinero de compras sigue en efectivo. Apagado de fábrica (`pay_errand_card`).
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS accepts_card boolean NOT NULL DEFAULT false;
ALTER TABLE public.driver_payment_info ADD COLUMN IF NOT EXISTS accepts_card boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS card_amount numeric(10, 2);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS card_due_at timestamptz;

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('pay_errand_card', 0, 'Encendido: la tarifa de un mandado se puede pagar con tarjeta', 'Tarjeta en mandados', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.orders_payment_method() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  type text := CASE WHEN NEW.kind <> 'business' THEN 'errand' WHEN NEW.fulfillment = 'service' THEN 'service' ELSE 'order' END;
BEGIN
  NEW.card_paid_at := NULL;
  NEW.card_amount := NULL;
  NEW.card_due_at := NULL;
  IF NEW.payment_method = 'card' THEN
    IF type = 'service' OR public.platform_setting('pay_' || type || '_card') IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'El pago con tarjeta todavía no está disponible';
    END IF;
    IF type = 'order' AND NOT coalesce((SELECT b.accepts_card FROM public.businesses b WHERE b.id = NEW.business_id), false) THEN
      RAISE EXCEPTION 'Este negocio no acepta tarjeta';
    END IF;
  ELSIF public.platform_setting('pay_' || type || '_cash') = 0 THEN
    RAISE EXCEPTION 'Por ahora no se aceptan pagos en efectivo';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS orders_00_card_paid_guard ON public.orders;
CREATE TRIGGER orders_00_card_paid_guard BEFORE UPDATE OF card_paid_at, card_amount, card_due_at ON public.orders
  FOR EACH ROW WHEN (OLD.card_paid_at IS DISTINCT FROM NEW.card_paid_at
                     OR OLD.card_amount IS DISTINCT FROM NEW.card_amount
                     OR OLD.card_due_at IS DISTINCT FROM NEW.card_due_at)
  EXECUTE FUNCTION public.orders_card_paid_guard();

-- Sin pago: un pedido no avanza; un mandado se puede asignar, pero no iniciar ni recibir dinero.
DROP TRIGGER IF EXISTS orders_00_card_unpaid ON public.orders;
CREATE TRIGGER orders_00_card_unpaid BEFORE UPDATE OF status, started_at, advance_collected_at ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.card_paid_at IS NULL AND NEW.status <> 'cancelled'
                     AND ((NEW.kind = 'business' AND OLD.status IS DISTINCT FROM NEW.status)
                          OR (NEW.kind = 'errand' AND (NEW.status IN ('in_transit', 'delivered')
                              OR OLD.started_at IS DISTINCT FROM NEW.started_at
                              OR OLD.advance_collected_at IS DISTINCT FROM NEW.advance_collected_at))))
  EXECUTE FUNCTION public.orders_card_unpaid_block();

-- Plazo para pagar un mandado: 15 minutos desde que un repartidor lo toma.
CREATE OR REPLACE FUNCTION public.orders_card_due() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  NEW.card_due_at := CASE WHEN NEW.status = 'assigned' THEN now() + interval '15 minutes' END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_zz_card_due ON public.orders;
CREATE TRIGGER orders_zz_card_due BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.kind = 'errand' AND NEW.card_paid_at IS NULL
                     AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.orders_card_due();

-- Un mandado con tarjeta solo se ofrece a quien la acepta.
CREATE OR REPLACE FUNCTION public.order_offers_card_filter() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.kind = 'errand' AND o.payment_method = 'card')
     AND NOT EXISTS (SELECT 1 FROM public.driver_payment_info i WHERE i.driver_id = NEW.driver_id AND i.accepts_card) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_offers_00_card ON public.order_offers;
CREATE TRIGGER order_offers_00_card BEFORE INSERT ON public.order_offers
  FOR EACH ROW EXECUTE FUNCTION public.order_offers_card_filter();

-- Con la tarifa ya pagada no se puede cambiar el precio.
CREATE OR REPLACE FUNCTION public.counteroffers_card_paid() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.card_paid_at IS NOT NULL) THEN
    RAISE EXCEPTION 'La tarifa ya está pagada: solo se puede aceptar como está';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_counteroffers_00_card ON public.order_counteroffers;
CREATE TRIGGER order_counteroffers_00_card BEFORE INSERT ON public.order_counteroffers
  FOR EACH ROW EXECUTE FUNCTION public.counteroffers_card_paid();

CREATE OR REPLACE FUNCTION public.order_card_paid(p_order uuid, p_payment_id text, p_amount numeric, p_fee numeric)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o public.orders;
  tz text;
  errand boolean;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.payment_method <> 'card' THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  -- La app y el webhook avisan del mismo cargo: la segunda vez no hace nada.
  IF EXISTS (SELECT 1 FROM public.order_payments WHERE mp_payment_id = p_payment_id) THEN
    RETURN 'known';
  END IF;
  errand := o.kind = 'errand';
  -- Cobrado de más (dos cargos), a destiempo o por otro monto: se registra y se devuelve.
  IF o.card_paid_at IS NOT NULL
     OR o.status <> (CASE WHEN errand THEN 'assigned' ELSE 'pending' END)
     OR p_amount IS DISTINCT FROM (CASE WHEN errand THEN o.delivery_cost ELSE o.total END) THEN
    INSERT INTO public.order_payments (mp_payment_id, order_id, amount, mp_fee, status)
    VALUES (p_payment_id, p_order, p_amount, coalesce(p_fee, 0), 'refund_pending');
    PERFORM public.request_card_refunds();
    RETURN 'refunding';
  END IF;
  INSERT INTO public.order_payments (mp_payment_id, order_id, amount, mp_fee, status)
  VALUES (p_payment_id, p_order, p_amount, coalesce(p_fee, 0), 'approved');
  UPDATE public.orders SET
    card_paid_at = now(),
    card_amount = p_amount,
    card_due_at = NULL,
    -- En un mandado queda efectivo por cobrar (compras, espera): se marca pagado al entregar.
    payment_status = CASE WHEN errand THEN payment_status ELSE 'paid' END,
    -- El negocio tiene su plazo completo para responder desde que se paga.
    expires_at = CASE WHEN NOT errand AND scheduled_for IS NULL THEN now() + public.order_accept_timeout() ELSE expires_at END
  WHERE id = p_order;
  IF errand THEN
    PERFORM public.send_push(
      ARRAY[o.driver_id], 'Mandado pagado',
      'El cliente ya pagó la tarifa con tarjeta. Puedes empezar.',
      jsonb_build_object('type', 'order_assigned', 'orderId', o.id));
    RETURN 'paid';
  END IF;
  SELECT timezone INTO tz FROM public.businesses WHERE id = o.business_id;
  PERFORM public.send_push(
    public.business_notify_targets(o.business_id, 'orders_new'),
    CASE o.fulfillment WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
    coalesce(o.client_name, 'Un cliente')
      || CASE WHEN o.scheduled_for IS NOT NULL THEN ' · ' || to_char(o.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI') ELSE '' END
      || ' · $' || to_char(o.total, 'FM999999990.00') || ' · pagado',
    jsonb_build_object('type', 'new_order', 'orderId', o.id));
  RETURN 'paid';
END $$;

CREATE OR REPLACE FUNCTION public.expire_unpaid_card_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system',
    cancellation_reason = 'No se completó el pago a tiempo', updated_at = now()
  WHERE payment_method = 'card' AND card_paid_at IS NULL
    AND ((kind = 'business' AND status = 'pending' AND created_at < now() - interval '15 minutes')
         OR (kind = 'errand' AND status = 'assigned' AND card_due_at < now()));
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM public.request_card_refunds();
  RETURN n;
END $$;

-- La comisión de Mercado Pago se descuenta completa a quien cobra: en un pedido, al negocio; en un mandado, al repartidor.
CREATE OR REPLACE FUNCTION public.orders_card_settle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pay public.order_payments;
  driver_part numeric := 0;
  note text;
BEGIN
  SELECT * INTO pay FROM public.order_payments WHERE order_id = NEW.id AND status = 'approved';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  note := ' (comisión de Mercado Pago $' || to_char(pay.mp_fee, 'FM999990.00') || ')';
  IF NEW.kind = 'errand' THEN
    INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
    VALUES (NEW.driver_id, NEW.id, 'card_sale', -(pay.amount - pay.mp_fee), 'Mandado pagado con tarjeta' || note);
    RETURN NULL;
  END IF;
  IF NEW.fulfillment = 'delivery' AND NEW.driver_type = 'independent' AND NEW.driver_id IS NOT NULL THEN
    driver_part := greatest(NEW.driver_fee, 0);
  END IF;
  IF driver_part > 0 THEN
    INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
    VALUES (NEW.driver_id, NEW.id, 'card_sale', -driver_part, 'Envío pagado con tarjeta');
  END IF;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'card_sale', -(pay.amount - driver_part - pay.mp_fee),
                            'Venta con tarjeta' || note);
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.order_offers_card_filter() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.counteroffers_card_paid() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  src text;
  old_sig regprocedure;
BEGIN
  -- Los avisos de un mandado no dependen del pago; los de un pedido sí.
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'orders_push_notify';
  IF position('IF NEW.payment_method = ''card'' AND NEW.card_paid_at IS NULL THEN' IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar orders_push_notify';
  END IF;
  EXECUTE replace(src, 'IF NEW.payment_method = ''card'' AND NEW.card_paid_at IS NULL THEN',
                       'IF NEW.kind = ''business'' AND NEW.payment_method = ''card'' AND NEW.card_paid_at IS NULL THEN');

  -- create_errand recibe la forma de pago (las apps anteriores no la mandan: efectivo).
  SELECT p.oid::regprocedure, pg_get_functiondef(p.oid) INTO STRICT old_sig, src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_errand';
  IF src !~ '\)\s+RETURNS uuid' OR position('errand_payment, subtotal, delivery_cost' IN src) = 0
     OR position('payment, p_advance, p_fee, 0,' IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar create_errand';
  END IF;
  src := regexp_replace(src, '\)(\s+RETURNS uuid)', ', p_card boolean DEFAULT false)\1');
  src := replace(src, 'errand_payment, subtotal, delivery_cost', 'payment_method, errand_payment, subtotal, delivery_cost');
  src := replace(src, 'payment, p_advance, p_fee, 0,', 'CASE WHEN p_card THEN ''card'' ELSE ''cash'' END, payment, p_advance, p_fee, 0,');
  EXECUTE 'DROP FUNCTION ' || old_sig;
  EXECUTE src;
  SELECT p.oid::regprocedure INTO STRICT old_sig
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_errand';
  EXECUTE 'REVOKE ALL ON FUNCTION ' || old_sig || ' FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION ' || old_sig || ' TO authenticated, service_role';
END $do$;

NOTIFY pgrst, 'reload schema';
