-- Tiempo limite para aceptar pedidos.
-- Un pedido 'pending' vence a los order_accept_timeout() de crearse; pg_cron lo pasa
-- cada minuto a 'cancelled' con cancelled_by = 'system'. El vencimiento lo decide la base
-- (no la app) para que funcione aunque el negocio tenga la app cerrada.

-- ---------- Columna y constante ----------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;

-- Unico lugar donde se define el tiempo limite.
CREATE OR REPLACE FUNCTION public.order_accept_timeout() RETURNS interval
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT interval '10 minutes' $$;

-- Pedidos pendientes ya existentes: cuentan desde su creacion.
UPDATE public.orders
SET expires_at = created_at + public.order_accept_timeout()
WHERE status = 'pending' AND expires_at IS NULL;

CREATE INDEX IF NOT EXISTS orders_pending_expiry_idx ON public.orders (expires_at) WHERE status = 'pending';

-- 'system' = cancelado automaticamente por falta de respuesta.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_cancelled_by_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_cancelled_by_check
  CHECK (cancelled_by IS NULL OR cancelled_by IN ('client','business','driver','system')) NOT VALID;

-- ---------- Vencimiento al insertar ----------
CREATE OR REPLACE FUNCTION public.orders_set_expiry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.status = 'pending' AND NEW.expires_at IS NULL THEN
    NEW.expires_at := now() + public.order_accept_timeout();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS orders_set_expiry ON public.orders;
CREATE TRIGGER orders_set_expiry BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_set_expiry();

-- ---------- Guardia: no aceptar un pedido ya vencido ----------
-- Igual que en 20260101000400, con la comprobacion de expires_at en pending -> accepted.
CREATE OR REPLACE FUNCTION public.orders_guard_update() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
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
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = OLD.business_id AND NEW.driver_id::text = ANY (b."ownDriverIds")
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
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

  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------- Job de vencimiento ----------
CREATE OR REPLACE FUNCTION public.expire_pending_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled',
      cancelled_by = 'system',
      cancellation_reason = 'El negocio no respondió a tiempo',
      updated_at = now()
  WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- SECURITY DEFINER: que no se pueda invocar desde la API (rpc).
REVOKE ALL ON FUNCTION public.expire_pending_orders() FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('expire-pending-orders', '* * * * *', $$SELECT public.expire_pending_orders()$$);
