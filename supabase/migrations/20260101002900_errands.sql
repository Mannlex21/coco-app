-- Mandados (errands): pedidos sin negocio que toma un repartidor independiente.
--
-- Se integran en `orders` (kind = 'errand', business_id NULL) para reutilizar todo lo que ya existe:
-- ofertas, limite de pedidos, PIN, incidencias, calificaciones, estadisticas y corte semanal.
--   * subtotal = dinero que el repartidor adelanta (o recoge) para el mandado; delivery_cost = tarifa.
--   * El cliente propone la tarifa (con un minimo por tipo) y el repartidor puede aceptarla o
--     contraofertar; el cliente acepta o rechaza la contraoferta.
--   * Minimos de tarifa, tope de dinero adelantado y demas limites los fija el administrador en
--     `platform_settings` (admin_set_setting).
-- Solo independientes: un propio en turno con un negocio no recibe mandados (igual que las ofertas).

-- =========================================================================================
-- 1. Configuracion de la plataforma (la cambia el administrador)
-- =========================================================================================
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key         text PRIMARY KEY,
  value       numeric NOT NULL CHECK (value >= 0),
  description text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_settings_select ON public.platform_settings;
CREATE POLICY platform_settings_select ON public.platform_settings FOR SELECT TO authenticated USING (true);

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('errand_min_fee_simple',    25,  'Tarifa mínima (MXN) de un mandado simple'),
  ('errand_min_fee_with_wait', 50,  'Tarifa mínima (MXN) de un mandado con espera'),
  ('errand_min_fee_document',  30,  'Tarifa mínima (MXN) de un mandado de documentos'),
  ('errand_max_advance',       500, 'Tope (MXN) de dinero que el repartidor adelanta o recoge en un mandado'),
  ('errand_open_minutes',      30,  'Minutos que un mandado espera repartidor antes de cancelarse'),
  ('errand_max_open_per_client', 3, 'Mandados abiertos (sin entregar) que un cliente puede tener a la vez')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.platform_setting(p_key text) RETURNS numeric
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v numeric;
BEGIN
  SELECT value INTO v FROM public.platform_settings WHERE key = p_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Falta la configuración %', p_key;
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.platform_setting(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.errand_type_label(p_type text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT CASE p_type
    WHEN 'simple' THEN 'Mandado'
    WHEN 'with_wait' THEN 'Mandado con espera'
    WHEN 'document' THEN 'Documentos'
    ELSE 'Mandado' END $$;

-- Cambia un valor de configuracion (solo SQL Editor / service_role):
--   select public.admin_set_setting('errand_max_advance', 800);
CREATE OR REPLACE FUNCTION public.admin_set_setting(p_key text, p_value numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_value IS NULL OR p_value < 0 THEN
    RAISE EXCEPTION 'El valor debe ser un número mayor o igual a 0';
  END IF;
  UPDATE public.platform_settings SET value = p_value, updated_at = now() WHERE key = p_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Configuración desconocida: %', p_key;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_setting(text, numeric) FROM PUBLIC, anon, authenticated;

-- =========================================================================================
-- 2. orders: un pedido puede ser un mandado
-- =========================================================================================
ALTER TABLE public.orders ALTER COLUMN business_id DROP NOT NULL;
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'business'
    CONSTRAINT orders_kind_check CHECK (kind IN ('business', 'errand')),
  ADD COLUMN IF NOT EXISTS errand_type text
    CONSTRAINT orders_errand_type_check CHECK (errand_type IN ('simple', 'with_wait', 'document')),
  ADD COLUMN IF NOT EXISTS errand_description text
    CONSTRAINT orders_errand_description_check CHECK (char_length(errand_description) <= 500),
  ADD COLUMN IF NOT EXISTS pickup_address text,
  ADD COLUMN IF NOT EXISTS pickup_location jsonb,
  ADD COLUMN IF NOT EXISTS errand_payment text
    CONSTRAINT orders_errand_payment_check CHECK (errand_payment IN ('driver_advances', 'driver_picks_up')),
  ADD COLUMN IF NOT EXISTS advance_collected_at timestamptz;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_kind_fields_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_kind_fields_check CHECK (
  (kind = 'business' AND business_id IS NOT NULL)
  OR (kind = 'errand' AND business_id IS NULL AND errand_type IS NOT NULL
      AND errand_description IS NOT NULL AND pickup_address IS NOT NULL AND errand_payment IS NOT NULL)
);

-- Un cliente solo crea pedidos de negocio por aqui; los mandados, con create_errand().
DROP POLICY IF EXISTS "Clientes pueden crear sus propias ordenes" ON public.orders;
CREATE POLICY "Clientes pueden crear sus propias ordenes" ON public.orders
  FOR INSERT WITH CHECK (auth.uid() = client_id AND kind = 'business');

ALTER TABLE public.order_reviews ALTER COLUMN business_id DROP NOT NULL;

-- =========================================================================================
-- 3. Contraofertas de tarifa
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.errand_counter_ttl() RETURNS interval
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT interval '10 minutes' $$;

CREATE TABLE IF NOT EXISTS public.order_counteroffers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount     numeric(10,2) NOT NULL CHECK (amount > 0),
  status     text NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE UNIQUE INDEX IF NOT EXISTS order_counteroffers_one_pending
  ON public.order_counteroffers (order_id, driver_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS order_counteroffers_driver_idx ON public.order_counteroffers (driver_id);
ALTER TABLE public.order_counteroffers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_counteroffers_select ON public.order_counteroffers;
CREATE POLICY order_counteroffers_select ON public.order_counteroffers FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_counteroffers.order_id AND o.client_id = auth.uid())
  );

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_counteroffers') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_counteroffers;
  END IF;
END $$;

-- Cuando el mandado deja de estar abierto (lo toman, se cancela) las contraofertas pendientes vencen.
CREATE OR REPLACE FUNCTION public.orders_close_counteroffers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.order_counteroffers SET status = 'expired'
  WHERE order_id = NEW.id AND status = 'pending';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_close_counteroffers() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_close_counteroffers ON public.orders;
CREATE TRIGGER orders_close_counteroffers AFTER UPDATE OF status, driver_id ON public.orders
  FOR EACH ROW
  WHEN (
    NEW.kind = 'errand'
    AND (OLD.status = 'accepted' AND OLD.driver_id IS NULL)
    AND NOT (NEW.status = 'accepted' AND NEW.driver_id IS NULL)
  )
  EXECUTE FUNCTION public.orders_close_counteroffers();

-- El repartidor propone otra tarifa para un mandado que se le ofrecio.
CREATE OR REPLACE FUNCTION public.driver_counteroffer(p_order_id uuid, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT kind, errand_type, status, driver_id, delivery_cost, client_id INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Este mandado no se te ofreció o la oferta venció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o ya no está disponible';
  END IF;
  IF p_amount IS NULL OR p_amount < public.platform_setting('errand_min_fee_' || ord.errand_type) THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%',
      to_char(public.platform_setting('errand_min_fee_' || ord.errand_type), 'FM999990.00');
  END IF;
  IF p_amount = ord.delivery_cost THEN
    RAISE EXCEPTION 'Es la misma tarifa que propone el cliente: acepta el mandado';
  END IF;

  UPDATE public.order_counteroffers SET status = 'withdrawn'
  WHERE order_id = p_order_id AND driver_id = auth.uid() AND status = 'pending';
  INSERT INTO public.order_counteroffers (order_id, driver_id, amount, expires_at)
  VALUES (p_order_id, auth.uid(), p_amount, now() + public.errand_counter_ttl());

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Contraoferta para tu mandado',
    driver_name || ' pide $' || to_char(p_amount, 'FM999990.00') || ' (propusiste $' || to_char(ord.delivery_cost, 'FM999990.00') || ')',
    jsonb_build_object('type', 'errand_counteroffer', 'orderId', p_order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.driver_counteroffer(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_counteroffer(uuid, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_withdraw_counteroffer(p_order_id uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.order_counteroffers SET status = 'withdrawn'
  WHERE order_id = p_order_id AND driver_id = auth.uid() AND status = 'pending'
$$;
REVOKE ALL ON FUNCTION public.driver_withdraw_counteroffer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_withdraw_counteroffer(uuid) TO authenticated;

-- El cliente acepta o rechaza una contraoferta. Al aceptar, el mandado queda asignado a ese
-- repartidor con la nueva tarifa (la app del cliente llamara a esta funcion).
CREATE OR REPLACE FUNCTION public.client_respond_counteroffer(p_counteroffer_id uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  c public.order_counteroffers;
  ord record;
BEGIN
  SELECT * INTO c FROM public.order_counteroffers WHERE id = p_counteroffer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  SELECT client_id, status, driver_id, subtotal INTO ord FROM public.orders WHERE id = c.order_id FOR UPDATE;
  IF ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  IF c.status <> 'pending' OR c.expires_at <= now() THEN
    RAISE EXCEPTION 'La contraoferta ya no está vigente';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.order_counteroffers SET status = 'rejected' WHERE id = c.id;
    PERFORM public.send_push(
      ARRAY[c.driver_id], 'Contraoferta rechazada',
      'El cliente no aceptó tu tarifa de $' || to_char(c.amount, 'FM999990.00'),
      jsonb_build_object('type', 'counteroffer_rejected', 'orderId', c.order_id)
    );
    RETURN;
  END IF;

  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o cancelado';
  END IF;
  IF c.driver_id NOT IN (SELECT public.available_independents()) THEN
    UPDATE public.order_counteroffers SET status = 'expired' WHERE id = c.id;
    RAISE EXCEPTION 'Ese repartidor ya no está disponible';
  END IF;

  -- Primero la contraoferta, para que el trigger no la marque como vencida.
  UPDATE public.order_counteroffers SET status = 'accepted' WHERE id = c.id;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'assigned', driver_id = c.driver_id, driver_type = 'independent',
      delivery_cost = c.amount, total = subtotal + c.amount
  WHERE id = c.order_id;

  PERFORM public.send_push(
    ARRAY[c.driver_id], 'Contraoferta aceptada',
    'Tu tarifa de $' || to_char(c.amount, 'FM999990.00') || ' fue aceptada',
    jsonb_build_object('type', 'order_assigned', 'orderId', c.order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.client_respond_counteroffer(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_respond_counteroffer(uuid, boolean) TO authenticated;

-- =========================================================================================
-- 4. Crear, cancelar y operar un mandado
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.create_errand(
  p_type text,
  p_description text,
  p_pickup_address text,
  p_pickup_location jsonb,
  p_delivery_address text,
  p_delivery_location jsonb,
  p_payment text,
  p_advance numeric,
  p_fee numeric
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  new_id uuid;
  min_fee numeric;
  payment text := p_payment;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'client' AND status <> 'suspended') THEN
    RAISE EXCEPTION 'Solo un cliente puede pedir un mandado';
  END IF;
  IF p_type NOT IN ('simple', 'with_wait', 'document') THEN
    RAISE EXCEPTION 'Tipo de mandado no válido';
  END IF;
  IF p_description IS NULL OR char_length(btrim(p_description)) < 3 OR char_length(p_description) > 500 THEN
    RAISE EXCEPTION 'Describe el mandado (de 3 a 500 caracteres)';
  END IF;
  IF coalesce(btrim(p_pickup_address), '') = '' OR coalesce(btrim(p_delivery_address), '') = '' THEN
    RAISE EXCEPTION 'Indica dónde se hace el mandado y dónde se entrega';
  END IF;
  IF p_advance IS NULL OR p_advance < 0 THEN
    RAISE EXCEPTION 'El dinero del mandado no es válido';
  END IF;
  IF p_advance > public.platform_setting('errand_max_advance') THEN
    RAISE EXCEPTION 'El dinero a adelantar no puede pasar de $%',
      to_char(public.platform_setting('errand_max_advance'), 'FM999990.00');
  END IF;
  IF p_advance = 0 THEN
    payment := 'driver_advances'; -- sin dinero de por medio no hay nada que recoger
  ELSIF payment NOT IN ('driver_advances', 'driver_picks_up') THEN
    RAISE EXCEPTION 'Elige cómo se maneja el dinero';
  END IF;
  min_fee := public.platform_setting('errand_min_fee_' || p_type);
  IF p_fee IS NULL OR p_fee < min_fee THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%', to_char(min_fee, 'FM999990.00');
  END IF;
  IF (
    SELECT count(*) FROM public.orders
    WHERE client_id = auth.uid() AND kind = 'errand' AND status IN ('accepted', 'assigned', 'in_transit')
  ) >= public.platform_setting('errand_max_open_per_client') THEN
    RAISE EXCEPTION 'Ya tienes demasiados mandados abiertos';
  END IF;

  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, delivery_address_text, delivery_location,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb),
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb),
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int)
  ) RETURNING id INTO new_id;

  PERFORM public.offer_to_independents(new_id);
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric) TO authenticated;

-- El cliente cancela su mandado mientras nadie lo toma o el repartidor aun no sale.
CREATE OR REPLACE FUNCTION public.cancel_errand(p_order_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT kind, client_id, status, advance_collected_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.status NOT IN ('accepted', 'assigned') THEN
    RAISE EXCEPTION 'Ya no puedes cancelar este mandado';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'El repartidor ya recogió tu dinero: contacta a soporte para cancelar';
  END IF;

  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'client', cancellation_reason = left(btrim(p_reason), 200)
  WHERE id = p_order_id;
END $$;
REVOKE ALL ON FUNCTION public.cancel_errand(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_errand(uuid, text) TO authenticated;

-- El repartidor confirma que ya recogio el adelanto con el cliente ("paso por el dinero").
CREATE OR REPLACE FUNCTION public.driver_collect_advance(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT kind, status, driver_id, errand_payment, subtotal, advance_collected_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.status <> 'assigned' OR ord.errand_payment <> 'driver_picks_up' OR ord.subtotal <= 0 THEN
    RAISE EXCEPTION 'Este mandado no requiere recoger dinero ahora';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders SET advance_collected_at = now() WHERE id = p_order_id;
END $$;
REVOKE ALL ON FUNCTION public.driver_collect_advance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_collect_advance(uuid) TO authenticated;

-- Un mandado que nadie toma a tiempo se cancela solo.
CREATE OR REPLACE FUNCTION public.expire_errands() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'system',
      cancellation_reason = 'Ningún repartidor tomó el mandado a tiempo', updated_at = now()
  WHERE kind = 'errand' AND status = 'accepted' AND driver_id IS NULL AND expires_at <= now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expire_errands() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('expire-errands', '* * * * *', $$SELECT public.expire_errands()$$);

-- =========================================================================================
-- 5. Funciones existentes, ahora con soporte de mandados (sin negocio)
-- =========================================================================================
-- Comprueba que quien llama puede tomar (o contraofertar) un pedido como independiente.
CREATE OR REPLACE FUNCTION public.driver_assert_can_take_order() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede tomar pedidos';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND status = 'suspended') THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND is_online
  ) THEN
    RAISE EXCEPTION 'Ponte en línea para tomar pedidos';
  END IF;
  IF public.driver_on_shift(auth.uid()) THEN
    RAISE EXCEPTION 'Estás en turno con tu negocio';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = auth.uid() AND bd.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND independent_mode
  ) THEN
    RAISE EXCEPTION 'Activa el modo independiente para tomar pedidos de otros negocios';
  END IF;
  IF (
    SELECT count(*) FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) >= (
    SELECT independent_max_orders FROM public.driver_availability WHERE driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Llegaste a tu límite de pedidos en curso';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.driver_assert_can_take_order() FROM PUBLIC, anon, authenticated;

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
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.errand_type IS DISTINCT FROM OLD.errand_type
     OR NEW.errand_description IS DISTINCT FROM OLD.errand_description
     OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
     OR NEW.pickup_location IS DISTINCT FROM OLD.pickup_location
     OR NEW.errand_payment IS DISTINCT FROM OLD.errand_payment
     OR NEW.advance_collected_at IS DISTINCT FROM OLD.advance_collected_at THEN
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
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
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

CREATE OR REPLACE FUNCTION public.orders_push_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  owner_id uuid;
BEGIN
  -- Mandado: no hay negocio. Solo se avisa al cliente si nadie lo tomo a tiempo.
  IF NEW.kind = 'errand' THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled'
       AND NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Mandado sin repartidor',
        'Ningún repartidor tomó tu mandado a tiempo. Puedes volver a pedirlo.',
        jsonb_build_object('type', 'errand_expired', 'orderId', NEW.id)
      );
    END IF;
    RETURN NEW;
  END IF;

  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Nuevo pedido',
        coalesce(NEW.client_name, 'Un cliente') || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_push_driver_notify() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  errand boolean := NEW.kind = 'errand';
  target uuid;       -- a quien se avisa del avance: el dueno o, en un mandado, el cliente
  label text;
BEGIN
  IF errand THEN
    target := NEW.client_id;
    label := 'Mandado';
  ELSE
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
    IF NOT FOUND THEN
      RETURN NEW;
    END IF;
    target := biz."ownerId";
    label := biz.name;
  END IF;

  -- El dueno asigna a un repartidor propio.
  IF OLD.status = 'accepted' AND NEW.status = 'assigned' AND NEW.driver_type = 'business' THEN
    PERFORM public.send_push(
      ARRAY[NEW.driver_id], 'Pedido asignado',
      label || ' · ' || NEW.delivery_address_text,
      jsonb_build_object('type', 'order_assigned', 'orderId', NEW.id)
    );
  -- Se lo quitan o lo cancelan con el repartidor ya asignado.
  ELSIF OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
        AND auth.uid() IS DISTINCT FROM OLD.driver_id
        AND NEW.status IN ('accepted', 'cancelled') THEN
    PERFORM public.send_push(
      ARRAY[OLD.driver_id],
      CASE WHEN NEW.status = 'cancelled' THEN 'Pedido cancelado' ELSE 'Pedido liberado' END,
      CASE
        WHEN errand THEN 'El cliente canceló el mandado'
        WHEN NEW.status = 'cancelled' THEN label || ' canceló el pedido'
        ELSE label || ' te quitó el pedido'
      END,
      jsonb_build_object('type', 'order_unassigned', 'orderId', NEW.id)
    );
  -- El repartidor avanza el pedido.
  ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    PERFORM public.send_push(
      ARRAY[target],
      CASE WHEN errand THEN 'Tu mandado va en camino' ELSE 'Pedido en camino' END,
      CASE WHEN errand THEN 'El repartidor ya va de regreso con tu mandado'
        ELSE 'Ya salió a entregar el pedido de ' || coalesce(NEW.client_name, 'tu cliente') END,
      jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
    );
  ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
    PERFORM public.send_push(
      ARRAY[target],
      CASE WHEN errand THEN 'Mandado entregado' ELSE 'Pedido entregado' END,
      CASE WHEN errand THEN 'Tu mandado fue entregado'
        ELSE 'Se entregó el pedido de ' || coalesce(NEW.client_name, 'tu cliente') END,
      jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.delivery_cost, o.expires_at, b.name AS business_name INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- La oferta de un pedido de negocio dura offer_ttl(); la de un mandado, lo que este abierto.
  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Envío $' || to_char(ord.delivery_cost, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;

CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, NEW.driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL
      AND (
        -- Un mandado se le ofrece a todo independiente en linea mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        OR b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT o.kind, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers
    WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'La oferta venció';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.notify_id],
    CASE WHEN ord.kind = 'errand' THEN 'Tu mandado fue tomado' ELSE 'Repartidor asignado' END,
    driver_name || ' tomó ' || CASE WHEN ord.kind = 'errand' THEN 'tu mandado' ELSE 'el pedido' END,
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

DROP FUNCTION IF EXISTS public.driver_offers(uuid);
CREATE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  business_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  subtotal numeric,
  delivery_cost numeric,
  total numeric,
  business_name text,
  business_address text,
  business_phone text,
  business_logo_url text,
  business_location jsonb,
  delivery_distance_km numeric,
  offer_expires_at timestamptz,
  items jsonb,
  kind text,
  errand_type text,
  errand_description text,
  errand_payment text,
  my_counteroffer numeric
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         coalesce(b.name, 'Mandado'), coalesce(b.address, ''), coalesce(b.phone, ''), b."logoUrl", b.location,
         -- Pedido de negocio: negocio -> cliente. Mandado: donde se hace -> donde se entrega.
         CASE WHEN o.kind = 'errand'
           THEN public.geo_distance_km(o.pickup_location, o.delivery_location)
           ELSE public.geo_distance_km(b.location, o.delivery_location) END,
         f.expires_at,
         coalesce((
           SELECT jsonb_agg(jsonb_build_object(
             'id', oi.id,
             'order_id', oi.order_id,
             'product_id', oi.product_id,
             'product_name', coalesce(oi.product_name, p.name),
             'quantity', oi.quantity,
             'price_at_order', oi.price_at_order,
             'selected_modifiers', oi.selected_modifiers
           ) ORDER BY oi.created_at)
           FROM public.order_items oi
           LEFT JOIN public.products p ON p.id = oi.product_id
           WHERE oi.order_id = o.id
         ), '[]'::jsonb),
         o.kind, o.errand_type, o.errand_description, o.errand_payment,
         (SELECT c.amount FROM public.order_counteroffers c
           WHERE c.order_id = o.id AND c.driver_id = auth.uid() AND c.status = 'pending' AND c.expires_at > now())
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_release_order(p_order_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT o.status, o.driver_id, o.advance_collected_at, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ya recogiste el dinero del cliente: repórtalo como problema para resolverlo';
  END IF;
  IF ord.status <> 'assigned' THEN
    RAISE EXCEPTION 'Solo puedes soltar un pedido que aún no recoges';
  END IF;

  PERFORM set_config('coco.driver_release', 'on', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = p_order_id;

  SELECT coalesce(name, 'El repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Pedido liberado',
    driver_name || ' soltó el pedido: ' || left(btrim(p_reason), 120),
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.driver_report_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  label text;
BEGIN
  SELECT o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo puedes reportar un problema de un pedido tuyo en curso';
  END IF;

  INSERT INTO public.order_incidents (order_id, driver_id, kind, note)
  VALUES (p_order_id, auth.uid(), p_kind, nullif(btrim(coalesce(p_note, '')), ''));

  label := CASE p_kind
    WHEN 'client_unreachable' THEN 'El cliente no contesta'
    WHEN 'wrong_address' THEN 'La dirección no existe o es incorrecta'
    WHEN 'business_delay' THEN 'El pedido no está listo en el negocio'
    ELSE 'Problema con el pedido'
  END;
  PERFORM public.send_push(
    ARRAY[ord.owner_id], 'Problema con un pedido',
    label || coalesce(': ' || left(nullif(btrim(coalesce(p_note, '')), ''), 100), ''),
    jsonb_build_object('type', 'order_incident', 'orderId', p_order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.rate_order(
  p_order_id uuid, p_driver_rating integer, p_business_rating integer, p_comment text DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT client_id, business_id, driver_id, status INTO ord FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'delivered' THEN
    RAISE EXCEPTION 'Solo puedes calificar un pedido entregado';
  END IF;
  -- Un mandado no tiene negocio: solo se califica al repartidor.
  IF ord.business_id IS NULL AND p_driver_rating IS NULL THEN
    RAISE EXCEPTION 'Califica al repartidor';
  END IF;
  INSERT INTO public.order_reviews (order_id, client_id, business_id, driver_id, driver_rating, business_rating, comment)
  VALUES (p_order_id, ord.client_id, ord.business_id, ord.driver_id, p_driver_rating,
          CASE WHEN ord.business_id IS NULL THEN NULL ELSE p_business_rating END,
          nullif(btrim(coalesce(p_comment, '')), ''));
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Este pedido ya fue calificado';
END $$;


NOTIFY pgrst, 'reload schema';
