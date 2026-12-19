-- El cliente cancela pedidos a negocio. Libre mientras el negocio no acepta; después, solo si se pasó el
-- tiempo máximo, de común acuerdo con el negocio, o lo revisa soporte. Las citas siguen con client_cancel_service.
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('order_cancel_after_minutes', 90, 'Minutos desde que el negocio acepta (o desde la hora del encargo) para que el cliente cancele un envío que no llega',
   'Minutos para cancelar un pedido atrasado', 'int', 15, 1440)
ON CONFLICT (key) DO NOTHING;

-- cancel_requested_at, errand_reports y errand_add_report ya existen (mandados) y sirven igual para pedidos.
CREATE OR REPLACE FUNCTION public.client_cancel_order(p_order uuid, p_reason text DEFAULT NULL, p_code text DEFAULT NULL) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
  note text := nullif(btrim(coalesce(p_reason, '')), '');
  label text;
  mins int := public.platform_setting('order_cancel_after_minutes')::int;
BEGIN
  SELECT kind, fulfillment, client_id, business_id, driver_id, status, accepted_at, scheduled_for,
         deposit_paid_at, deposit_reported_at, cancel_requested_at INTO o
  FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'business' OR o.fulfillment = 'service' OR o.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF o.status NOT IN ('pending', 'accepted', 'assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Ya no puedes cancelar este pedido';
  END IF;

  IF o.status = 'pending' THEN
    IF note IS NULL THEN
      RAISE EXCEPTION 'Indica el motivo';
    END IF;
    label := note;
  ELSE
    label := CASE p_code
      WHEN 'overdue' THEN 'No llegó en el tiempo máximo'
      WHEN 'mutual' THEN 'De común acuerdo con el negocio'
      WHEN 'other' THEN 'Otro motivo'
    END;
    IF label IS NULL THEN
      RAISE EXCEPTION 'El negocio ya aceptó: elige un motivo válido para cancelar';
    END IF;
    note := label || coalesce(': ' || note, '');
  END IF;

  -- Con anticipo de por medio, o por otro motivo, decide el administrador.
  IF p_code = 'other' AND o.status <> 'pending' OR o.deposit_paid_at IS NOT NULL OR o.deposit_reported_at IS NOT NULL THEN
    PERFORM public.errand_add_report(p_order, o.driver_id, left(label, 80), note);
    RETURN 'review';
  END IF;

  IF o.status <> 'pending' AND p_code = 'mutual' THEN
    IF o.cancel_requested_at IS NULL THEN
      PERFORM set_config('coco.transit_resolve', 'on', true);
      UPDATE public.orders SET cancel_requested_at = now() WHERE id = p_order;
      PERFORM set_config('coco.transit_resolve', 'off', true);
      PERFORM public.send_push(
        public.business_notify_targets(o.business_id, 'orders_updates'),
        'El cliente pide cancelar', 'Confirma o rechaza la cancelación del pedido.',
        jsonb_build_object('type', 'order_cancel_request', 'orderId', p_order));
    END IF;
    RETURN 'requested';
  END IF;

  IF o.status <> 'pending' THEN
    -- Recogida en tienda: el que tarda en pasar es el cliente.
    IF o.fulfillment <> 'delivery' THEN
      RAISE EXCEPTION 'Ese motivo solo aplica a envíos a domicilio';
    END IF;
    IF now() < greatest(o.accepted_at, o.scheduled_for) + make_interval(mins => mins) THEN
      RAISE EXCEPTION 'Podrás cancelar por atraso después de % minutos', mins;
    END IF;
    PERFORM public.errand_add_report(p_order, o.driver_id, label, note);
  END IF;

  -- transit_resolve: el guard de pedidos no frena la cancelación aunque el cliente sea también del negocio.
  PERFORM set_config('coco.transit_resolve', 'on', true);
  UPDATE public.orders SET status = 'cancelled', cancelled_by = 'client', cancellation_reason = left(note, 200),
    cancel_requested_at = NULL WHERE id = p_order;
  PERFORM set_config('coco.transit_resolve', 'off', true);
  RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.client_cancel_order(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_cancel_order(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.business_cancel_respond(p_order uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
BEGIN
  SELECT kind, client_id, business_id, status, cancel_requested_at INTO o
  FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'business' OR NOT public.has_business_permission(o.business_id, 'orders_cancel') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF o.status NOT IN ('accepted', 'assigned', 'in_transit') OR o.cancel_requested_at IS NULL THEN
    RAISE EXCEPTION 'No hay una cancelación por responder';
  END IF;
  PERFORM set_config('coco.transit_resolve', 'on', true);
  IF p_accept THEN
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'client',
      cancellation_reason = 'De común acuerdo', cancel_requested_at = NULL WHERE id = p_order;
  ELSE
    UPDATE public.orders SET cancel_requested_at = NULL WHERE id = p_order;
  END IF;
  PERFORM set_config('coco.transit_resolve', 'off', true);
  -- Al repartidor y al negocio ya les avisa el trigger de cancelación.
  PERFORM public.send_push(ARRAY[o.client_id],
    CASE WHEN p_accept THEN 'Pedido cancelado' ELSE 'Cancelación rechazada' END,
    CASE WHEN p_accept THEN 'El negocio aceptó la cancelación.' ELSE 'El negocio no aceptó cancelar.' END,
    jsonb_build_object('type', 'order_cancel_response', 'orderId', p_order));
END $$;
REVOKE ALL ON FUNCTION public.business_cancel_respond(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_cancel_respond(uuid, boolean) TO authenticated;

-- Los reportes de pedidos a negocio salen como 'order' (antes todo errand_reports salía como mandado).
CREATE OR REPLACE FUNCTION public.app_admin_driver_reports()
 RETURNS TABLE(id uuid, kind text, order_id uuid, driver_name text, client_name text, note text, photo text, happened_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, 'load'::text, r.order_id, d.name::text, o.client_name::text, r.note, r.photo_path, r.created_at
  FROM public.load_reports r JOIN public.orders o ON o.id = r.order_id JOIN public.users d ON d.id = r.driver_id
  WHERE r.status = 'pending'
  UNION ALL
  SELECT e.order_id, 'wait'::text, e.order_id, d.name::text, o.client_name::text,
         'El cliente reportó la espera', e.arrival_photo, e.wait_reported_at
  FROM public.errand_extras e JOIN public.orders o ON o.id = e.order_id JOIN public.users d ON d.id = o.driver_id
  WHERE e.wait_reported_at > now() - interval '30 days'
  UNION ALL
  SELECT x.id, CASE WHEN o.kind = 'errand' THEN 'errand' ELSE 'order' END, x.order_id,
         coalesce(d.name, 'Repartidor')::text, o.client_name::text, x.note, NULL::text, x.created_at
  FROM public.errand_reports x JOIN public.orders o ON o.id = x.order_id LEFT JOIN public.users d ON d.id = x.driver_id
  WHERE x.status = 'pending'
  ORDER BY 8 DESC LIMIT 100;
END $function$;

CREATE OR REPLACE FUNCTION public.app_admin_resolve_errand_report(p_id uuid, p_cancel boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r public.errand_reports;
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.errand_reports SET status = 'resolved', resolved_at = now()
  WHERE id = p_id AND status = 'pending' RETURNING * INTO r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya revisado';
  END IF;
  IF p_cancel THEN
    PERFORM set_config('coco.errand_action', 'on', true);
    PERFORM set_config('coco.transit_resolve', 'on', true);
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'Cancelado por soporte'
    WHERE id = r.order_id AND status IN ('pending', 'accepted', 'assigned', 'in_transit');
    PERFORM set_config('coco.errand_action', 'off', true);
    PERFORM set_config('coco.transit_resolve', 'off', true);
  END IF;
  PERFORM public.admin_log('errand_report', 'order', r.order_id::text, jsonb_build_object('cancel', p_cancel));
END $$;

-- El cierre automático no da por entregado (ni cobra) un pedido con cancelación pendiente.
CREATE OR REPLACE FUNCTION public.close_stale_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  hrs int := public.platform_setting('order_auto_close_hours')::int;
  r record;
  n int := 0;
BEGIN
  IF hrs <= 0 THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT o.id FROM public.orders o
    WHERE ((o.fulfillment = 'service' AND o.status = 'accepted' AND o.scheduled_for < now() - make_interval(hours => hrs))
        OR (o.fulfillment <> 'service' AND o.accepted_at < now() - make_interval(hours => hrs)
            AND (o.status IN ('assigned', 'in_transit') OR (o.fulfillment = 'pickup' AND o.status = 'accepted'))))
      AND o.cancel_requested_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.errand_reports e WHERE e.order_id = o.id AND e.status = 'pending')
    LIMIT 200
  LOOP
    BEGIN
      UPDATE public.orders SET status = 'delivered', auto_closed_at = now() WHERE id = r.id;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo cerrar el pedido %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN n;
END $$;

NOTIFY pgrst, 'reload schema';
