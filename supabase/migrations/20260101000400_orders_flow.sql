-- Flujo de pedidos (Fase 1): columnas faltantes, reglas de transicion de estado,
-- snapshots de cliente/producto y Realtime.
--
-- Estados: pending -> accepted -> assigned -> in_transit -> delivered; cancelled
-- desde pending/accepted/assigned. El negocio gestiona pending/accepted/assigned;
-- in_transit/delivered los avanza el repartidor.

-- ---------- Columnas nuevas ----------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS client_name         text,
  ADD COLUMN IF NOT EXISTS client_phone        text,
  ADD COLUMN IF NOT EXISTS driver_type         text,
  ADD COLUMN IF NOT EXISTS payment_status      text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS cancelled_by        text,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS delivered_at        timestamptz;

-- NOT VALID: se exige a filas nuevas/actualizadas sin reescribir datos previos.
ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check CHECK (status IN ('pending','accepted','assigned','in_transit','delivered','cancelled')) NOT VALID,
  ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN ('pending','paid')) NOT VALID,
  ADD CONSTRAINT orders_driver_type_check CHECK (driver_type IS NULL OR driver_type IN ('business','independent')) NOT VALID,
  ADD CONSTRAINT orders_cancelled_by_check CHECK (cancelled_by IS NULL OR cancelled_by IN ('client','business','driver')) NOT VALID;

-- Snapshot del nombre del producto (el catalogo puede cambiar despues del pedido).
-- selected_modifiers (jsonb) guarda un snapshot: [{ "name": text, "price": number }].
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS product_name text;

CREATE INDEX IF NOT EXISTS orders_business_created_idx ON public.orders (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_business_status_idx  ON public.orders (business_id, status);
CREATE INDEX IF NOT EXISTS order_items_order_idx       ON public.order_items (order_id);

-- ---------- Snapshots al insertar (no dependen del cliente) ----------
CREATE OR REPLACE FUNCTION public.orders_fill_client() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  SELECT u.name, u.phone INTO NEW.client_name, NEW.client_phone
    FROM public.users u WHERE u.id = NEW.client_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS orders_fill_client ON public.orders;
CREATE TRIGGER orders_fill_client BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_fill_client();

CREATE OR REPLACE FUNCTION public.order_items_fill_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  SELECT p.name INTO NEW.product_name FROM public.products p WHERE p.id = NEW.product_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS order_items_fill_product ON public.order_items;
CREATE TRIGGER order_items_fill_product BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_fill_product();

-- ---------- Guardia de actualizaciones ----------
-- Las politicas RLS dejan UPDATE abierto al dueno y al repartidor, pero sin limitar
-- columnas. Aqui se fijan los montos/cliente para todos y se valida la maquina de estados
-- del negocio. auth.uid() NULL (service_role / SQL editor) queda exento.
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
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente ni los montos del pedido';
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
      NULL;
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

DROP TRIGGER IF EXISTS orders_guard_update ON public.orders;
CREATE TRIGGER orders_guard_update BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_guard_update();

-- ---------- Realtime (respeta RLS) ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_items') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_items;
  END IF;
END $$;
