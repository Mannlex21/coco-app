-- Asignacion automatica de repartidor propio.
-- El negocio puede activar "autoAssignDrivers": al aceptar un pedido, la base lo asigna al
-- repartidor activo con menos pedidos en curso. Con el ajuste apagado, el dueno puede
-- pedirlo pedido por pedido (auto_assign_order). Si no hay repartidor disponible, el pedido
-- sigue 'accepted' (visible para independientes) y se avisa al dueno por push.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS "autoAssignDrivers" boolean NOT NULL DEFAULT false;

-- ---------- Eleccion del repartidor ----------
-- Menos pedidos en curso (asignados o en camino, en cualquier negocio); en empate, el que
-- lleva mas tiempo sin recibir un pedido. No hay estado "en linea" del repartidor todavia.
CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.pick_auto_driver(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- Boton "Asignar automaticamente" ----------
-- El UPDATE corre con la sesion del dueno: orders_guard_update valida la transicion
-- accepted -> assigned y fija driver_type, igual que en la asignacion manual.
CREATE OR REPLACE FUNCTION public.auto_assign_order(p_order_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  chosen uuid;
BEGIN
  SELECT business_id, status INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;

  chosen := public.pick_auto_driver(ord.business_id);
  IF chosen IS NULL THEN
    RAISE EXCEPTION 'No hay repartidores propios disponibles';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = chosen, driver_type = 'business'
  WHERE id = p_order_id;
  RETURN chosen;
END $$;

REVOKE ALL ON FUNCTION public.auto_assign_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_assign_order(uuid) TO authenticated;

-- ---------- Asignacion al aceptar ----------
CREATE OR REPLACE FUNCTION public.orders_auto_assign() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  chosen uuid;
BEGIN
  SELECT "ownerId", "autoAssignDrivers" INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND OR NOT biz."autoAssignDrivers" THEN
    RETURN NEW;
  END IF;

  chosen := public.pick_auto_driver(NEW.business_id);
  IF chosen IS NULL THEN
    PERFORM public.send_push(
      ARRAY[biz."ownerId"],
      'Sin repartidor disponible',
      'El pedido quedó visible para repartidores independientes',
      jsonb_build_object('type', 'no_driver', 'orderId', NEW.id)
    );
    RETURN NEW;
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = chosen, driver_type = 'business'
  WHERE id = NEW.id AND status = 'accepted';
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.orders_auto_assign() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_auto_assign ON public.orders;
CREATE TRIGGER orders_auto_assign AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'accepted')
  EXECUTE FUNCTION public.orders_auto_assign();

NOTIFY pgrst, 'reload schema';
