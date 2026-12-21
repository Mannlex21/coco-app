-- El cliente libera el PIN de su mandado a distancia (cuando quien recibe no puede darlo al repartidor).
CREATE OR REPLACE FUNCTION public.client_release_errand_pin(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT id, kind, client_id, driver_id, status, pin_required, pin_released_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.driver_id IS NULL OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo se libera el código de un mandado en curso';
  END IF;
  IF NOT ord.pin_required OR ord.pin_released_at IS NOT NULL THEN
    RAISE EXCEPTION 'Este mandado ya no requiere código';
  END IF;

  PERFORM set_config('coco.pin_action', 'on', true);
  UPDATE public.orders SET pin_released_at = now() WHERE id = p_order_id;
  PERFORM set_config('coco.pin_action', 'off', true);
  UPDATE public.order_pins SET attempts = 0, locked_until = NULL WHERE order_id = p_order_id;
  -- Si había un reporte de PIN pendiente, ya no hace falta.
  UPDATE public.errand_reports SET status = 'resolved', resolved_at = now()
  WHERE order_id = p_order_id AND status = 'pending' AND note LIKE 'PIN: %';

  PERFORM public.send_push(ARRAY[ord.driver_id], 'PIN liberado',
    'El cliente liberó el código: ya puedes confirmar la entrega.',
    jsonb_build_object('type', 'pin_released', 'orderId', p_order_id));
END $$;
REVOKE ALL ON FUNCTION public.client_release_errand_pin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_release_errand_pin(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
