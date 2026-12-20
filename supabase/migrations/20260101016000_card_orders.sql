-- Pago con tarjeta de pedidos de productos (envío y recoger). Apagado de fábrica (`pay_order_card` = 0).
-- El pedido se crea sin pagar: el negocio no se entera ni puede aceptarlo hasta que Mercado Pago apruebe el cargo
-- (`order_card_paid`, solo service_role). Si se cancela se pide la devolución; al entregarse se abona a quien toca.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS card_paid_at timestamptz;

CREATE TABLE IF NOT EXISTS public.order_payments (
  mp_payment_id text PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  amount numeric(10, 2) NOT NULL CHECK (amount > 0),
  mp_fee numeric(10, 2) NOT NULL DEFAULT 0 CHECK (mp_fee >= 0),
  status text NOT NULL CHECK (status IN ('approved', 'refund_pending', 'refunded', 'refund_failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_payments_order ON public.order_payments (order_id);
-- Sin políticas: solo las funciones del servidor la leen y la escriben.
ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.business_ledger DROP CONSTRAINT IF EXISTS business_ledger_kind_check;
ALTER TABLE public.business_ledger ADD CONSTRAINT business_ledger_kind_check
  CHECK (kind IN ('platform_fee', 'free_shipping_credit', 'payment', 'charge', 'adjustment', 'payout', 'card_sale'));
ALTER TABLE public.driver_ledger DROP CONSTRAINT IF EXISTS driver_ledger_kind_check;
ALTER TABLE public.driver_ledger ADD CONSTRAINT driver_ledger_kind_check
  CHECK (kind IN ('platform_fee', 'payment', 'charge', 'adjustment', 'payout', 'card_sale'));

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('pay_order_card', 0, 'Encendido: los pedidos de productos se pueden pagar con tarjeta', 'Tarjeta en pedidos', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.orders_payment_method() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  type text := CASE WHEN NEW.kind <> 'business' THEN 'errand' WHEN NEW.fulfillment = 'service' THEN 'service' ELSE 'order' END;
BEGIN
  NEW.card_paid_at := NULL;
  IF NEW.payment_method = 'card' THEN
    IF type <> 'order' OR public.platform_setting('pay_order_card') IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'El pago con tarjeta todavía no está disponible';
    END IF;
  ELSIF public.platform_setting('pay_' || type || '_cash') = 0 THEN
    RAISE EXCEPTION 'Por ahora no se aceptan pagos en efectivo';
  END IF;
  RETURN NEW;
END $$;

-- La marca de pagado solo la pone el servidor (sin sesión de usuario).
CREATE OR REPLACE FUNCTION public.orders_card_paid_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'El pago se registra solo';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_00_card_paid_guard ON public.orders;
CREATE TRIGGER orders_00_card_paid_guard BEFORE UPDATE OF card_paid_at ON public.orders
  FOR EACH ROW WHEN (OLD.card_paid_at IS DISTINCT FROM NEW.card_paid_at)
  EXECUTE FUNCTION public.orders_card_paid_guard();

CREATE OR REPLACE FUNCTION public.orders_card_unpaid_block() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  RAISE EXCEPTION 'El cliente todavía no termina de pagar';
END $$;
DROP TRIGGER IF EXISTS orders_00_card_unpaid ON public.orders;
CREATE TRIGGER orders_00_card_unpaid BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.card_paid_at IS NULL
                     AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status <> 'cancelled')
  EXECUTE FUNCTION public.orders_card_unpaid_block();

-- Sin pago no hay avisos; al aprobarse, order_card_paid avisa del pedido nuevo.
DO $do$
DECLARE
  src text;
  anchor text := 'SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'orders_push_notify';
  IF position(anchor IN src) = 0 THEN
    RAISE EXCEPTION 'No se encontró dónde filtrar los avisos';
  END IF;
  EXECUTE replace(src, anchor,
    E'IF NEW.payment_method = ''card'' AND NEW.card_paid_at IS NULL THEN\n    RETURN NEW;\n  END IF;\n  ' || anchor);
END $do$;

-- Pide la devolución a la función mp-refund (misma dirección base y secreto que los avisos).
CREATE OR REPLACE FUNCTION public.request_card_refunds() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.order_payments WHERE status = 'refund_pending') THEN
    RETURN;
  END IF;
  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';
  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Devoluciones sin configurar: faltan push_function_url / push_function_secret en Vault';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := replace(fn_url, 'send-push', 'mp-refund'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := '{}'::jsonb
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'request_card_refunds fallo: %', SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION public.order_card_paid(p_order uuid, p_payment_id text, p_amount numeric, p_fee numeric)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o public.orders;
  tz text;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.payment_method <> 'card' THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  -- La app y el webhook avisan del mismo cargo: la segunda vez no hace nada.
  IF EXISTS (SELECT 1 FROM public.order_payments WHERE mp_payment_id = p_payment_id) THEN
    RETURN 'known';
  END IF;
  -- Cobrado de más (dos cargos), a destiempo o por otro monto: se registra y se devuelve.
  IF o.status <> 'pending' OR o.card_paid_at IS NOT NULL OR p_amount IS DISTINCT FROM o.total THEN
    INSERT INTO public.order_payments (mp_payment_id, order_id, amount, mp_fee, status)
    VALUES (p_payment_id, p_order, p_amount, coalesce(p_fee, 0), 'refund_pending');
    PERFORM public.request_card_refunds();
    RETURN 'refunding';
  END IF;
  INSERT INTO public.order_payments (mp_payment_id, order_id, amount, mp_fee, status)
  VALUES (p_payment_id, p_order, p_amount, coalesce(p_fee, 0), 'approved');
  UPDATE public.orders SET
    card_paid_at = now(),
    payment_status = 'paid',
    -- El negocio tiene su plazo completo para responder desde que se paga.
    expires_at = CASE WHEN scheduled_for IS NULL THEN now() + public.order_accept_timeout() ELSE expires_at END
  WHERE id = p_order;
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

CREATE OR REPLACE FUNCTION public.orders_card_cancelled() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.order_payments SET status = 'refund_pending', updated_at = now()
  WHERE order_id = NEW.id AND status = 'approved';
  PERFORM public.request_card_refunds();
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_card_cancelled ON public.orders;
CREATE TRIGGER orders_card_cancelled AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public.orders_card_cancelled();

-- Entregado: Coco tiene el dinero. El repartidor independiente recibe su envío; el negocio, el resto. La comisión de
-- Mercado Pago la paga el negocio, salvo la parte del envío.
CREATE OR REPLACE FUNCTION public.orders_card_settle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pay public.order_payments;
  fee numeric;
  driver_part numeric := 0;
BEGIN
  SELECT * INTO pay FROM public.order_payments WHERE order_id = NEW.id AND status = 'approved';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  fee := round(pay.mp_fee * greatest(pay.amount - NEW.delivery_cost, 0) / pay.amount, 2);
  IF NEW.fulfillment = 'delivery' AND NEW.driver_type = 'independent' AND NEW.driver_id IS NOT NULL THEN
    driver_part := greatest(NEW.driver_fee - NEW.driver_fee_extra, 0);
  END IF;
  IF driver_part > 0 THEN
    INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
    VALUES (NEW.driver_id, NEW.id, 'card_sale', -driver_part, 'Envío pagado con tarjeta');
  END IF;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'card_sale', -(pay.amount - driver_part - fee),
                            'Venta con tarjeta (comisión de Mercado Pago $' || to_char(fee, 'FM999990.00') || ')');
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_card_settle ON public.orders;
CREATE TRIGGER orders_card_settle AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered')
  EXECUTE FUNCTION public.orders_card_settle();

-- A los 15 minutos sin pagar, el pedido se cancela (regresa el inventario apartado).
CREATE OR REPLACE FUNCTION public.expire_unpaid_card_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system',
    cancellation_reason = 'No se completó el pago a tiempo', updated_at = now()
  WHERE status = 'pending' AND payment_method = 'card' AND card_paid_at IS NULL
    AND created_at < now() - interval '15 minutes';
  GET DIAGNOSTICS n = ROW_COUNT;
  -- Reintenta las devoluciones que se hayan quedado sin pedir.
  PERFORM public.request_card_refunds();
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.order_card_paid(uuid, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_card_paid(uuid, text, numeric, numeric) TO service_role;
REVOKE ALL ON FUNCTION public.request_card_refunds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_unpaid_card_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.orders_card_cancelled() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.orders_card_settle() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('expire-unpaid-card-orders', '* * * * *', 'SELECT public.expire_unpaid_card_orders()');

NOTIFY pgrst, 'reload schema';
