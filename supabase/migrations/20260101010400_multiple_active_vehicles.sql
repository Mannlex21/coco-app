-- Varios vehículos activos a la vez. Antes solo uno estaba «en uso»; ahora el repartidor puede tener
-- activos los que quiera (para recibir pedidos con ellos) y desactivar los demás, pero SIEMPRE queda al
-- menos uno activo.
--   * Ofertas: se le ofrece un pedido si CUALQUIERA de sus vehículos activos cumple el mínimo
--     (driver_vehicle_ok usa el de mayor rango entre los activos).
--   * Al asignarse un pedido se guarda el vehículo activo más pequeño que cumpla el mínimo del pedido.
DROP INDEX IF EXISTS public.driver_vehicles_one_active;

CREATE OR REPLACE FUNCTION public.driver_vehicle_ok(p_driver_id uuid, p_min text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT p_min IS NULL OR coalesce(
    (SELECT max(public.vehicle_rank(v.type)) FROM public.driver_vehicles v WHERE v.driver_id = p_driver_id AND v.is_active),
    0
  ) >= public.vehicle_rank(p_min)
$$;
REVOKE ALL ON FUNCTION public.driver_vehicle_ok(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.orders_set_vehicle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IS NULL THEN
    NEW.vehicle_id := NULL;
  ELSIF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    SELECT v.id INTO NEW.vehicle_id
    FROM public.driver_vehicles v
    WHERE v.driver_id = NEW.driver_id AND v.is_active
      AND (NEW.min_vehicle IS NULL OR public.vehicle_rank(v.type) >= public.vehicle_rank(NEW.min_vehicle))
    ORDER BY public.vehicle_rank(v.type), v.created_at
    LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_vehicle() FROM PUBLIC, anon, authenticated;

-- Activa o desactiva un vehículo. No se puede desactivar el único activo.
CREATE OR REPLACE FUNCTION public.driver_set_vehicle_active(p_id uuid, p_active boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  was boolean;
BEGIN
  SELECT is_active INTO was FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF p_active IS NOT TRUE THEN
    IF was AND NOT EXISTS (
      SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND is_active AND id <> p_id
    ) THEN
      RAISE EXCEPTION 'Siempre debes tener al menos un vehículo activo';
    END IF;
    UPDATE public.driver_vehicles SET is_active = false WHERE id = p_id;
  ELSE
    UPDATE public.driver_vehicles SET is_active = true WHERE id = p_id AND NOT is_active;
    PERFORM public.offer_open_orders_to_driver(auth.uid());
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.driver_set_vehicle_active(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_set_vehicle_active(uuid, boolean) TO authenticated;

-- Borrar: un vehículo activo solo se borra si queda otro activo; el último vehículo, sin pedidos en curso.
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
  IF v.is_active AND NOT EXISTS (
    SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND is_active AND id <> p_id
  ) THEN
    IF EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND id <> p_id) THEN
      RAISE EXCEPTION 'Es tu único vehículo activo: activa otro antes de borrarlo';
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

NOTIFY pgrst, 'reload schema';
