-- Todos los mandados llevan PIN de entrega: si recibe otra persona, el cliente le comparte el código (por WhatsApp, desde la app).
-- Si el PIN no se puede dar, el repartidor reporta el problema y el administrador lo libera desde la app de admin.
CREATE OR REPLACE FUNCTION public.orders_set_pin_required() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  NEW.pin_required := NEW.business_id IS NOT NULL OR NEW.kind = 'errand';
  NEW.pin_released_at := NULL;
  RETURN NEW;
END $$;

-- create_errand ya no necesita avisar nada (la migración 17800 le había puesto coco.errand_pin).
DO $do$
DECLARE
  src text;
  cleaned text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_errand';
  cleaned := regexp_replace(src, 'PERFORM set_config\(''coco\.errand_pin'',.*?true\);\s*', '', 's');
  IF cleaned = src THEN
    RAISE EXCEPTION 'No se pudo ajustar create_errand';
  END IF;
  EXECUTE cleaned;
END $do$;

-- El repartidor avisa que no puede confirmar la entrega con el PIN. Llega a soporte como cualquier reporte de mandado;
-- el texto empieza con «PIN: » para que el admin vea la opción de liberarlo.
CREATE OR REPLACE FUNCTION public.driver_report_pin_problem(p_order uuid, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT kind, status, driver_id, pin_required, pin_released_at INTO ord FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.status <> 'in_transit' THEN
    RAISE EXCEPTION 'El PIN se pide en la última parada';
  END IF;
  IF NOT ord.pin_required OR ord.pin_released_at IS NOT NULL THEN
    RAISE EXCEPTION 'Este mandado ya no requiere PIN';
  END IF;
  IF EXISTS (SELECT 1 FROM public.errand_reports WHERE order_id = p_order AND status = 'pending') THEN
    RAISE EXCEPTION 'Ya hay un reporte pendiente de este mandado: soporte lo revisará';
  END IF;
  PERFORM public.errand_add_report(p_order, auth.uid(), 'El repartidor no puede confirmar la entrega con el PIN',
    'PIN: ' || coalesce(nullif(btrim(p_note), ''), 'No pudo confirmar la entrega con el PIN'));
END $$;
REVOKE ALL ON FUNCTION public.driver_report_pin_problem(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_report_pin_problem(uuid, text) TO authenticated;

-- El administrador libera el PIN del mandado de un reporte y lo cierra: el repartidor ya puede entregar sin código.
CREATE OR REPLACE FUNCTION public.app_admin_release_pin(p_report uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r public.errand_reports;
  ord record;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO r FROM public.errand_reports WHERE id = p_report AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya revisado';
  END IF;
  SELECT id, client_id, driver_id, status, pin_required, pin_released_at INTO ord FROM public.orders WHERE id = r.order_id FOR UPDATE;
  IF NOT FOUND OR ord.status NOT IN ('assigned', 'in_transit') OR NOT ord.pin_required OR ord.pin_released_at IS NOT NULL THEN
    RAISE EXCEPTION 'El PIN de este mandado ya no se puede liberar';
  END IF;

  PERFORM set_config('coco.pin_action', 'on', true);
  UPDATE public.orders SET pin_released_at = now() WHERE id = ord.id;
  PERFORM set_config('coco.pin_action', 'off', true);
  UPDATE public.order_pins SET attempts = 0, locked_until = NULL WHERE order_id = ord.id;
  UPDATE public.errand_reports SET status = 'resolved', resolved_at = now() WHERE id = r.id;
  PERFORM public.admin_log('release_pin', 'order', ord.id::text, jsonb_build_object('report', r.id));

  PERFORM public.send_push(ARRAY[ord.driver_id], 'PIN liberado',
    'Soporte liberó el PIN: ya puedes confirmar la entrega.',
    jsonb_build_object('type', 'pin_released', 'orderId', ord.id));
  PERFORM public.send_push(ARRAY[ord.client_id], 'Entrega sin PIN',
    'Soporte liberó el código de entrega de tu mandado.',
    jsonb_build_object('type', 'pin_released', 'orderId', ord.id));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_release_pin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_release_pin(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
