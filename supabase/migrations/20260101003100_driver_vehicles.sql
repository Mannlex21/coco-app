-- Vehiculos del repartidor y pedidos que exigen cierto vehiculo (fletes, muebles...).
--
--   * Un repartidor registra varios vehiculos (bicicleta, moto, auto, camioneta, van, camion) pero
--     solo UNO esta en uso a la vez (indice unico parcial). Cambiar de vehiculo no se puede con
--     pedidos en curso.
--   * Un pedido puede pedir un vehiculo minimo (orders.min_vehicle): los mandados de tipo flete
--     piden al menos camioneta, y un negocio puede fijar el minimo de todas sus entregas
--     (businesses.delivery_min_vehicle). Los tipos van de menor a mayor capacidad:
--     bicycle < motorcycle < car < pickup < van < truck; un vehiculo mayor cubre a uno menor.
--   * Sin minimo (NULL) cualquiera puede tomar el pedido, con o sin vehiculo registrado.
--   * Al asignarse un pedido se guarda el vehiculo usado (orders.vehicle_id) y su cliente o el
--     negocio pueden ver tipo, color y placa.

-- =========================================================================================
-- 1. Tipos de vehiculo y configuracion
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.vehicle_rank(p_type text) RETURNS integer
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT CASE p_type
    WHEN 'bicycle' THEN 1 WHEN 'motorcycle' THEN 2 WHEN 'car' THEN 3
    WHEN 'pickup' THEN 4 WHEN 'van' THEN 5 WHEN 'truck' THEN 6
    ELSE 0 END $$;

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('errand_min_fee_freight', 150, 'Tarifa mínima (MXN) de un flete o mudanza'),
  ('driver_max_vehicles',    5,   'Vehículos que un repartidor puede registrar')
ON CONFLICT (key) DO NOTHING;

-- =========================================================================================
-- 2. Vehiculos
-- =========================================================================================
CREATE TABLE IF NOT EXISTS public.driver_vehicles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN ('bicycle', 'motorcycle', 'car', 'pickup', 'van', 'truck')),
  brand      text CHECK (char_length(brand) <= 40),
  model      text CHECK (char_length(model) <= 40),
  color      text CHECK (char_length(color) <= 30),
  plate      text CHECK (char_length(plate) <= 12),
  photo_url  text,
  is_active  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT driver_vehicles_plate_required CHECK (type = 'bicycle' OR plate IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS driver_vehicles_one_active ON public.driver_vehicles (driver_id) WHERE is_active;
CREATE UNIQUE INDEX IF NOT EXISTS driver_vehicles_plate_per_driver ON public.driver_vehicles (driver_id, upper(plate)) WHERE plate IS NOT NULL;
ALTER TABLE public.driver_vehicles ENABLE ROW LEVEL SECURITY;

-- Alta y edicion (p_id NULL = vehiculo nuevo). El primero queda en uso automaticamente.
CREATE OR REPLACE FUNCTION public.driver_save_vehicle(
  p_id uuid, p_type text, p_brand text, p_model text, p_color text, p_plate text, p_photo_url text
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v_plate text := nullif(upper(btrim(coalesce(p_plate, ''))), '');
  vid uuid;
  was_active boolean;
  old_type text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede registrar vehículos';
  END IF;
  IF public.vehicle_rank(p_type) = 0 THEN
    RAISE EXCEPTION 'Tipo de vehículo no válido';
  END IF;
  IF p_type <> 'bicycle' AND v_plate IS NULL THEN
    RAISE EXCEPTION 'Indica la placa del vehículo';
  END IF;
  IF p_type = 'bicycle' THEN
    v_plate := NULL;
  END IF;

  IF p_id IS NULL THEN
    IF (SELECT count(*) FROM public.driver_vehicles WHERE driver_id = auth.uid())
       >= public.platform_setting('driver_max_vehicles') THEN
      RAISE EXCEPTION 'Ya registraste el máximo de vehículos';
    END IF;
    INSERT INTO public.driver_vehicles (driver_id, type, brand, model, color, plate, photo_url, is_active)
    VALUES (
      auth.uid(), p_type, nullif(btrim(p_brand), ''), nullif(btrim(p_model), ''),
      nullif(btrim(p_color), ''), v_plate, p_photo_url,
      NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid())
    ) RETURNING id INTO vid;
    RETURN vid;
  END IF;

  SELECT is_active, type INTO was_active, old_type
  FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF was_active AND old_type <> p_type AND EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Termina tus pedidos en curso antes de cambiar el tipo de vehículo';
  END IF;

  UPDATE public.driver_vehicles
  SET type = p_type, brand = nullif(btrim(p_brand), ''), model = nullif(btrim(p_model), ''),
      color = nullif(btrim(p_color), ''), plate = v_plate, photo_url = p_photo_url
  WHERE id = p_id;
  IF was_active THEN
    PERFORM public.offer_open_orders_to_driver(auth.uid());
  END IF;
  RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.driver_save_vehicle(uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_save_vehicle(uuid, text, text, text, text, text, text) TO authenticated;

-- Pone un vehiculo en uso (solo uno a la vez) y le abre las ofertas que ese vehiculo permite.
CREATE OR REPLACE FUNCTION public.driver_set_active_vehicle(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid()) THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Termina tus pedidos en curso antes de cambiar de vehículo';
  END IF;
  UPDATE public.driver_vehicles SET is_active = false WHERE driver_id = auth.uid() AND is_active AND id <> p_id;
  UPDATE public.driver_vehicles SET is_active = true WHERE id = p_id AND NOT is_active;
  PERFORM public.offer_open_orders_to_driver(auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.driver_set_active_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_set_active_vehicle(uuid) TO authenticated;

-- El vehiculo en uso no se borra mientras haya otros (cambia primero) ni con pedidos en curso.
CREATE OR REPLACE FUNCTION public.driver_delete_vehicle(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v record;
BEGIN
  SELECT is_active INTO v FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF v.is_active THEN
    IF EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND id <> p_id) THEN
      RAISE EXCEPTION 'Es el vehículo en uso: pon otro en uso antes de borrarlo';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
    ) THEN
      RAISE EXCEPTION 'Termina tus pedidos en curso antes de borrar tu vehículo';
    END IF;
  END IF;
  DELETE FROM public.driver_vehicles WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.driver_delete_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_delete_vehicle(uuid) TO authenticated;

-- Rango del vehiculo en uso (0 = sin vehiculo registrado) y si cumple un minimo (NULL = cualquiera).
CREATE OR REPLACE FUNCTION public.driver_vehicle_ok(p_driver_id uuid, p_min text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT p_min IS NULL OR coalesce(
    (SELECT public.vehicle_rank(v.type) FROM public.driver_vehicles v WHERE v.driver_id = p_driver_id AND v.is_active),
    0
  ) >= public.vehicle_rank(p_min)
$$;
REVOKE ALL ON FUNCTION public.driver_vehicle_ok(uuid, text) FROM PUBLIC, anon, authenticated;

-- =========================================================================================
-- 3. Pedidos y negocios con requisito de vehiculo
-- =========================================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS min_vehicle text
    CONSTRAINT orders_min_vehicle_check CHECK (min_vehicle IN ('bicycle', 'motorcycle', 'car', 'pickup', 'van', 'truck')),
  ADD COLUMN IF NOT EXISTS vehicle_id uuid REFERENCES public.driver_vehicles(id) ON DELETE SET NULL;
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS delivery_min_vehicle text
    CONSTRAINT businesses_delivery_min_vehicle_check CHECK (delivery_min_vehicle IN ('bicycle', 'motorcycle', 'car', 'pickup', 'van', 'truck'));

-- Lo ve su dueno y, mientras dure el pedido, el cliente o el negocio de un pedido que lo usa.
DROP POLICY IF EXISTS driver_vehicles_select ON public.driver_vehicles;
CREATE POLICY driver_vehicles_select ON public.driver_vehicles FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.vehicle_id = driver_vehicles.id
        AND (o.client_id = auth.uid() OR public.is_business_owner(o.business_id))
    )
  );

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_errand_type_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_errand_type_check
  CHECK (errand_type IN ('simple', 'with_wait', 'document', 'freight'));

CREATE OR REPLACE FUNCTION public.errand_type_label(p_type text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT CASE p_type
    WHEN 'simple' THEN 'Mandado'
    WHEN 'with_wait' THEN 'Mandado con espera'
    WHEN 'document' THEN 'Documentos'
    WHEN 'freight' THEN 'Flete'
    ELSE 'Mandado' END $$;

-- Al asignarse un pedido se guarda el vehiculo en uso del repartidor.
CREATE OR REPLACE FUNCTION public.orders_set_vehicle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS NULL THEN
    NEW.vehicle_id := NULL;
  ELSIF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    SELECT id INTO NEW.vehicle_id FROM public.driver_vehicles WHERE driver_id = NEW.driver_id AND is_active;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_vehicle() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_set_vehicle ON public.orders;
CREATE TRIGGER orders_set_vehicle BEFORE UPDATE OF driver_id ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_set_vehicle();

-- =========================================================================================
-- 4. Funciones existentes, ahora con el requisito de vehiculo
-- =========================================================================================
-- Abre a un repartidor en linea las ofertas que siguen abiertas y que su vehiculo permite.
CREATE OR REPLACE FUNCTION public.offer_open_orders_to_driver(p_driver_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, p_driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle)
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
END $$;
REVOKE ALL ON FUNCTION public.offer_open_orders_to_driver(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.offer_open_orders_to_driver(NEW.driver_id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_online_offers() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.expires_at, b.name AS business_name INTO ord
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
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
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

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT o.kind, o.min_vehicle, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN
    RAISE EXCEPTION 'Este pedido requiere un vehículo más grande que el que tienes en uso';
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

CREATE OR REPLACE FUNCTION public.driver_counteroffer(p_order_id uuid, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT kind, errand_type, min_vehicle, status, driver_id, delivery_cost, client_id INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN
    RAISE EXCEPTION 'Este mandado requiere un vehículo más grande que el que tienes en uso';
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
  SELECT client_id, status, driver_id, subtotal, min_vehicle INTO ord FROM public.orders WHERE id = c.order_id FOR UPDATE;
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
  IF c.driver_id NOT IN (SELECT public.available_independents())
     OR NOT public.driver_vehicle_ok(c.driver_id, ord.min_vehicle) THEN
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
  PERFORM set_config('coco.errand_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[c.driver_id], 'Contraoferta aceptada',
    'Tu tarifa de $' || to_char(c.amount, 'FM999990.00') || ' fue aceptada',
    jsonb_build_object('type', 'order_assigned', 'orderId', c.order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  JOIN public.businesses b ON b.id = bd.business_id
  JOIN public.driver_availability a ON a.driver_id = bd.driver_id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = bd.driver_id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  JOIN public.users u ON u.id = bd.driver_id AND u.status <> 'suspended'
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
    AND NOT bd.paused AND public.is_on_shift(bd.schedule, b.timezone)
    AND public.driver_vehicle_ok(bd.driver_id, b.delivery_min_vehicle)
    -- Limite que fija el dueno para este repartidor (se ignora el del modo independiente).
    AND (SELECT count(*) FROM public.orders o
          WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')) < bd.max_active_orders
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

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
  my_counteroffer numeric,
  min_vehicle text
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
           WHERE c.order_id = o.id AND c.driver_id = auth.uid() AND c.status = 'pending' AND c.expires_at > now()),
         o.min_vehicle
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    AND public.driver_vehicle_ok(auth.uid(), o.min_vehicle)
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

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
     OR NEW.advance_collected_at IS DISTINCT FROM OLD.advance_collected_at
     OR NEW.min_vehicle IS DISTINCT FROM OLD.min_vehicle
     OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id THEN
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

CREATE OR REPLACE FUNCTION public.orders_check_business()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder", delivery_min_vehicle INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF biz.status IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;
  IF NEW.subtotal < biz."minOrder" THEN
    RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz."minOrder", 'FM999990.00');
  END IF;
  NEW.min_vehicle := biz.delivery_min_vehicle;
  RETURN NEW;
END $function$;

DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric);
CREATE OR REPLACE FUNCTION public.create_errand(
  p_type text,
  p_description text,
  p_pickup_address text,
  p_pickup_location jsonb,
  p_delivery_address text,
  p_delivery_location jsonb,
  p_payment text,
  p_advance numeric,
  p_fee numeric,
  p_min_vehicle text DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  new_id uuid;
  min_fee numeric;
  payment text := p_payment;
  min_vehicle text := p_min_vehicle;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'client' AND status <> 'suspended') THEN
    RAISE EXCEPTION 'Solo un cliente puede pedir un mandado';
  END IF;
  IF p_type NOT IN ('simple', 'with_wait', 'document', 'freight') THEN
    RAISE EXCEPTION 'Tipo de mandado no válido';
  END IF;
  IF p_type = 'freight' THEN
    min_vehicle := coalesce(min_vehicle, 'pickup');
    IF public.vehicle_rank(min_vehicle) < public.vehicle_rank('pickup') THEN
      RAISE EXCEPTION 'Un flete necesita al menos una camioneta';
    END IF;
  END IF;
  IF min_vehicle IS NOT NULL AND public.vehicle_rank(min_vehicle) = 0 THEN
    RAISE EXCEPTION 'Vehículo no válido';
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
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb),
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb),
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle
  ) RETURNING id INTO new_id;

  PERFORM public.offer_to_independents(new_id);
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_my_account() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  keep_auth boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.status IN ('pending', 'accepted', 'assigned', 'in_transit')
      AND (o.client_id = uid OR o.driver_id = uid
           OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid))
  ) THEN
    RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid AND coalesce("weeklyDebt", 0) > 0) THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);

  -- Negocios: sin pedidos se borran; con pedidos se desactivan y se despersonalizan.
  DELETE FROM public.products
  WHERE business_id IN (
    SELECT b.id FROM public.businesses b
    WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id));
  DELETE FROM public.businesses b
  WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id);
  UPDATE public.businesses
  SET status = 'inactive', "isOpen" = false, "autoSchedule" = false,
      "autoAssignDrivers" = false, "autoAssignIndependents" = false,
      phone = '', description = NULL, "logoUrl" = NULL, "coverUrl" = NULL
  WHERE "ownerId" = uid;

  -- Datos propios de la cuenta
  DELETE FROM public.push_tokens WHERE user_id = uid;
  DELETE FROM public.user_addresses WHERE user_id = uid;
  DELETE FROM public.business_drivers WHERE driver_id = uid;
  DELETE FROM public.driver_link_codes WHERE driver_id = uid;
  DELETE FROM public.driver_availability WHERE driver_id = uid;
  DELETE FROM public.driver_vehicles WHERE driver_id = uid;
  DELETE FROM public.order_offers WHERE driver_id = uid;
  DELETE FROM public.code_redeem_attempts WHERE user_id = uid;

  keep_auth := EXISTS (SELECT 1 FROM public.orders WHERE client_id = uid OR driver_id = uid)
            OR EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid);

  IF keep_auth THEN
    UPDATE public.users
    SET name = 'Usuario eliminado', phone = NULL, email = NULL, avatar_url = NULL, fcm_token = NULL,
        last_active_business_id = NULL, status = 'suspended',
        notification_prefs = '{}'::jsonb, updated_at = now()
    WHERE id = uid;
    DELETE FROM auth.identities WHERE user_id = uid;
    DELETE FROM auth.sessions WHERE user_id = uid;
    UPDATE auth.users
    SET email = 'eliminado-' || uid || '@eliminado.invalid', phone = NULL,
        encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
        banned_until = 'infinity', updated_at = now()
    WHERE id = uid;
  ELSE
    DELETE FROM public.users WHERE id = uid;
    DELETE FROM auth.users WHERE id = uid;
  END IF;

  PERFORM set_config('coco.business_admin', 'off', true);
END $$;


NOTIFY pgrst, 'reload schema';
