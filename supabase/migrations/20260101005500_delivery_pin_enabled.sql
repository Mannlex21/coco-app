-- PIN de entrega activo.
-- Cliente (app-client) ya muestra el PIN y repartidor (app-driver) ya lo captura, asi que se exige.
-- Antes, 5 intentos fallidos bloqueaban el pedido sin salida ("pide ayuda al negocio" no tenia
-- ninguna accion detras). Ahora el bloqueo dura 10 minutos y despues se pueden volver a intentar 5.

ALTER TABLE public.order_pins ADD COLUMN IF NOT EXISTS locked_until timestamptz;

CREATE OR REPLACE FUNCTION public.delivery_pin_required() RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT true $$;

CREATE OR REPLACE FUNCTION public.confirm_delivery(p_order_id uuid, p_pin text DEFAULT NULL) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  expected record;
BEGIN
  SELECT status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'in_transit' THEN
    RAISE EXCEPTION 'El pedido no está en camino';
  END IF;

  IF public.delivery_pin_required() THEN
    SELECT pin, attempts, locked_until INTO expected FROM public.order_pins WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este pedido no tiene PIN: pide ayuda al negocio';
    END IF;
    IF expected.locked_until IS NOT NULL AND expected.locked_until > now() THEN
      RAISE EXCEPTION 'Demasiados intentos: espera unos minutos y vuelve a intentar';
    END IF;
    IF p_pin IS DISTINCT FROM expected.pin THEN
      IF expected.attempts + 1 >= 5 THEN
        UPDATE public.order_pins SET attempts = 0, locked_until = now() + interval '10 minutes'
        WHERE order_id = p_order_id;
      ELSE
        UPDATE public.order_pins SET attempts = attempts + 1 WHERE order_id = p_order_id;
      END IF;
      RETURN false;
    END IF;
  END IF;

  PERFORM set_config('coco.delivery_confirm', 'on', true);
  UPDATE public.orders SET status = 'delivered' WHERE id = p_order_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.confirm_delivery(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_delivery(uuid, text) TO authenticated;
