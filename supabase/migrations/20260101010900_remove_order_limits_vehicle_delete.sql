-- =========================================================================================
-- 1. Se quita el limite de "pedidos a la vez" (del repartidor independiente y del repartidor propio).
--    El dueño decide a quien asignar desde el pedido; "el que tenga menos pedidos en curso" sigue
--    siendo el criterio de pick_auto_driver (ya no hay tope).
-- 2. Borrar un vehiculo fallaba con "No se pueden modificar los datos del cliente...": el FK
--    orders.vehicle_id ON DELETE SET NULL actualiza los pedidos y orders_guard_update lo rechazaba.
--    Ademas, el unico vehiculo no se puede borrar (hay que agregar otro antes).
-- =========================================================================================

-- ---------- 1. Limite de pedidos ----------
CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = u.id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  WHERE u.role = 'driver' AND u.status <> 'suspended'
    AND NOT public.driver_on_shift(u.id)
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;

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
END $$;
REVOKE ALL ON FUNCTION public.driver_assert_can_take_order() FROM PUBLIC, anon, authenticated;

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
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

-- El aviso al repartidor ya no menciona el limite.
CREATE OR REPLACE FUNCTION public.business_drivers_notify_changes() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz_name text;
  changes text[] := ARRAY[]::text[];
BEGIN
  SELECT name INTO biz_name FROM public.businesses WHERE id = NEW.business_id;

  IF NEW.paused IS DISTINCT FROM OLD.paused THEN
    changes := changes || CASE WHEN NEW.paused THEN 'te pausó' ELSE 'te reactivó' END;
  END IF;
  IF NEW.schedule IS DISTINCT FROM OLD.schedule THEN
    changes := changes || CASE WHEN NEW.schedule IS NULL THEN 'quitó tu horario' ELSE 'cambió tu horario' END;
  END IF;

  PERFORM public.send_push(
    ARRAY[NEW.driver_id],
    coalesce(biz_name, 'Tu negocio'),
    coalesce(biz_name, 'El negocio') || ' ' || array_to_string(changes, ' y '),
    jsonb_build_object('type', 'link_updated')
  );
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.business_drivers_notify_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS business_drivers_notify_changes ON public.business_drivers;
CREATE TRIGGER business_drivers_notify_changes AFTER UPDATE OF paused, schedule
  ON public.business_drivers
  FOR EACH ROW
  WHEN (
    OLD.status = 'active' AND NEW.status = 'active' AND (
      NEW.paused IS DISTINCT FROM OLD.paused
      OR NEW.schedule IS DISTINCT FROM OLD.schedule
    )
  )
  EXECUTE FUNCTION public.business_drivers_notify_changes();

DROP FUNCTION IF EXISTS public.update_business_driver(uuid, boolean, jsonb, integer);
CREATE OR REPLACE FUNCTION public.update_business_driver(p_link_id uuid, p_paused boolean, p_schedule jsonb)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
BEGIN
  SELECT business_id INTO biz FROM public.business_drivers WHERE id = p_link_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repartidor no encontrado';
  END IF;
  IF NOT public.has_business_permission(biz, 'drivers_manage') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF p_schedule IS NOT NULL THEN
    IF jsonb_typeof(p_schedule->'days') <> 'array' OR jsonb_array_length(p_schedule->'days') = 0
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(p_schedule->'days') d WHERE d::int NOT BETWEEN 0 AND 6
       )
       OR (p_schedule->>'start')::time = (p_schedule->>'end')::time THEN
      RAISE EXCEPTION 'Horario no válido';
    END IF;
  END IF;
  UPDATE public.business_drivers SET paused = p_paused, schedule = p_schedule WHERE id = p_link_id;
END $$;
REVOKE ALL ON FUNCTION public.update_business_driver(uuid, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_business_driver(uuid, boolean, jsonb) TO authenticated;

ALTER TABLE public.business_drivers DROP COLUMN IF EXISTS max_active_orders;
ALTER TABLE public.driver_availability DROP COLUMN IF EXISTS independent_max_orders;

-- ---------- 2. Borrar vehiculo ----------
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
  IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND id <> p_id) THEN
    RAISE EXCEPTION 'Es tu único vehículo: agrega otro antes de borrarlo, o edítalo si cambiaste de vehículo';
  END IF;
  IF v.is_active AND NOT EXISTS (
    SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND is_active AND id <> p_id
  ) THEN
    RAISE EXCEPTION 'Es tu único vehículo activo: activa otro antes de borrarlo';
  END IF;
  -- El FK pone en NULL el vehiculo de los pedidos que lo usaron; el guard de pedidos lo permite con esta marca.
  PERFORM set_config('coco.service_action', 'on', true);
  DELETE FROM public.driver_vehicles WHERE id = p_id;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.driver_delete_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_delete_vehicle(uuid) TO authenticated;
