-- Borrar un vehículo (a mano o al eliminar la cuenta) vacía orders.vehicle_id por la llave foránea, y la validación de
-- pedidos lo tomaba como un cambio del repartidor: quien ya había entregado un pedido no podía eliminar su cuenta.
-- Se permite solo ese caso (el vehículo ya no existe), igual que con la dirección borrada.
DO $$
DECLARE
  def text := pg_get_functiondef('public.orders_guard_update()'::regprocedure);
  old_line constant text := 'OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id';
BEGIN
  IF position(old_line IN def) = 0 THEN
    RAISE EXCEPTION 'orders_guard_update no tiene la condición esperada';
  END IF;
  EXECUTE replace(def, old_line,
    'OR (NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
         AND NOT (NEW.vehicle_id IS NULL
                  AND NOT EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.id = OLD.vehicle_id)))');
END $$;
