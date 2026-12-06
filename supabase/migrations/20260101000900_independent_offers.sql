-- Oferta de pedidos a repartidores independientes.
-- El negocio puede activar "autoAssignIndependents": al aceptar un pedido (y si no se asigno a un
-- repartidor propio) se avisa por push a los independientes disponibles y el primero que lo
-- acepta se queda con el pedido. Tambien se puede ofrecer pedido por pedido (boton).
-- Disponible = "En linea" (driver_availability) y sin pedido asignado ni en camino.
-- La app de repartidor (poner En linea, ver ofertas, aceptar) aun no existe: esto deja la base lista.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS "autoAssignIndependents" boolean NOT NULL DEFAULT false;

-- ---------- Disponibilidad del repartidor ----------
CREATE TABLE IF NOT EXISTS public.driver_availability (
  driver_id  uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  is_online  boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS driver_availability_select ON public.driver_availability;
CREATE POLICY driver_availability_select ON public.driver_availability
  FOR SELECT TO authenticated USING (driver_id = auth.uid());
DROP POLICY IF EXISTS driver_availability_insert ON public.driver_availability;
CREATE POLICY driver_availability_insert ON public.driver_availability
  FOR INSERT TO authenticated WITH CHECK (driver_id = auth.uid() AND public.is_driver());
DROP POLICY IF EXISTS driver_availability_update ON public.driver_availability;
CREATE POLICY driver_availability_update ON public.driver_availability
  FOR UPDATE TO authenticated USING (driver_id = auth.uid()) WITH CHECK (driver_id = auth.uid());

-- ---------- Ofertas enviadas ----------
-- A quien se aviso cada pedido: evita avisar dos veces al mismo repartidor y permite al dueno
-- ver a cuantos se ofrecio. Se escribe solo desde las funciones.
CREATE TABLE IF NOT EXISTS public.order_offers (
  order_id   uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  offered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, driver_id)
);
CREATE INDEX IF NOT EXISTS order_offers_driver_idx ON public.order_offers (driver_id);
ALTER TABLE public.order_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_offers_select ON public.order_offers;
CREATE POLICY order_offers_select ON public.order_offers
  FOR SELECT TO authenticated USING (
    driver_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_offers.order_id AND public.is_business_owner(o.business_id)
    )
  );

-- ---------- Quien esta disponible ----------
-- Independientes: repartidores en linea y libres que no son repartidores propios de este
-- negocio (esos se asignan por la via de repartidores propios).
CREATE OR REPLACE FUNCTION public.available_independents(p_business_id uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  WHERE u.role = 'driver'
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.driver_id = u.id AND o.status IN ('assigned', 'in_transit')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.business_drivers bd
      WHERE bd.driver_id = u.id AND bd.business_id = p_business_id AND bd.status = 'active'
    )
$$;

-- Avisa a los independientes disponibles que aun no habian recibido la oferta.
CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.business_id, o.delivery_cost, b.name AS business_name INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers (order_id, driver_id)
    SELECT p_order_id, d FROM public.available_independents(ord.business_id) AS d
    ON CONFLICT DO NOTHING
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    'Pedido disponible',
    ord.business_name || ' · Envío $' || to_char(ord.delivery_cost, 'FM999990.00'),
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;

REVOKE ALL ON FUNCTION public.available_independents(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.offer_to_independents(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- Boton del dueno: "Ofrecer a repartidores independientes" ----------
-- Devuelve a cuantos independientes se ha ofrecido el pedido en total.
CREATE OR REPLACE FUNCTION public.offer_order_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  total integer;
BEGIN
  SELECT business_id, status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*) INTO total FROM public.order_offers WHERE order_id = p_order_id;
  IF total = 0 THEN
    RAISE EXCEPTION 'No hay repartidores independientes disponibles';
  END IF;
  RETURN total;
END $$;

-- ---------- El independiente toma el pedido (primero en aceptar) ----------
CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede tomar pedidos';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND is_online
  ) THEN
    RAISE EXCEPTION 'Ponte en línea para tomar pedidos';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un pedido en curso';
  END IF;

  SELECT o.business_id, o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Repartidor asignado',
    driver_name || ' tomó el pedido',
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

REVOKE ALL ON FUNCTION public.offer_order_to_independents(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_independent_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offer_order_to_independents(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_independent_order(uuid) TO authenticated;

-- ---------- Al aceptar: propios primero, despues independientes ----------
-- Sustituye al de 20260101000800. El boton "asignar automaticamente a un propio" desaparece:
-- la asignacion a propios queda solo en el interruptor.
DROP FUNCTION IF EXISTS public.auto_assign_order(uuid);

CREATE OR REPLACE FUNCTION public.orders_auto_assign() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  chosen uuid;
  offered integer := 0;
BEGIN
  SELECT "ownerId", "autoAssignDrivers", "autoAssignIndependents" INTO biz
  FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND OR NOT (biz."autoAssignDrivers" OR biz."autoAssignIndependents") THEN
    RETURN NEW;
  END IF;

  IF biz."autoAssignDrivers" THEN
    chosen := public.pick_auto_driver(NEW.business_id);
    IF chosen IS NOT NULL THEN
      UPDATE public.orders
      SET status = 'assigned', driver_id = chosen, driver_type = 'business'
      WHERE id = NEW.id AND status = 'accepted';
      RETURN NEW;
    END IF;
  END IF;

  IF biz."autoAssignIndependents" THEN
    offered := public.offer_to_independents(NEW.id);
  END IF;

  IF offered = 0 THEN
    PERFORM public.send_push(
      ARRAY[biz."ownerId"],
      'Sin repartidor disponible',
      'El pedido quedó visible para repartidores independientes',
      jsonb_build_object('type', 'no_driver', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
