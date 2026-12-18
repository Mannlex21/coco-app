-- Candado de cancelación: libre hasta que el repartidor inicia; después, solo con motivo del catálogo.
CREATE TABLE IF NOT EXISTS public.errand_cancel_reasons (
  code     text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  label    text NOT NULL CHECK (char_length(label) BETWEEN 3 AND 80),
  -- overdue: solo vencido el tiempo máximo · no_activity: sin avances · mutual: el repartidor confirma · review: lo revisa el admin
  rule     text NOT NULL CHECK (rule IN ('overdue', 'no_activity', 'mutual', 'review')),
  position integer NOT NULL DEFAULT 0,
  active   boolean NOT NULL DEFAULT true
);
ALTER TABLE public.errand_cancel_reasons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS errand_cancel_reasons_select ON public.errand_cancel_reasons;
CREATE POLICY errand_cancel_reasons_select ON public.errand_cancel_reasons FOR SELECT TO authenticated USING (true);
INSERT INTO public.errand_cancel_reasons (code, label, rule, position) VALUES
  ('overdue', 'No cumplió el tiempo máximo', 'overdue', 1),
  ('no_response', 'El repartidor no responde', 'no_activity', 2),
  ('mutual', 'De común acuerdo con el repartidor', 'mutual', 3),
  ('other', 'Otro motivo (lo revisa soporte)', 'review', 4)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('errand_no_response_minutes', 15, 'Minutos sin avances para que el cliente cancele porque el repartidor no responde',
   'Minutos sin avances para cancelar', 'int', 5, 240)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cancel_requested_at timestamptz;

CREATE TABLE IF NOT EXISTS public.errand_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reason      text NOT NULL,
  note        text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS errand_reports_one_pending ON public.errand_reports (order_id) WHERE status = 'pending';
ALTER TABLE public.errand_reports ENABLE ROW LEVEL SECURITY; -- solo por funciones

CREATE OR REPLACE FUNCTION public.errand_add_report(p_order uuid, p_driver uuid, p_reason text, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  INSERT INTO public.errand_reports (order_id, driver_id, reason, note)
  VALUES (p_order, p_driver, p_reason, left(btrim(p_note), 300))
  ON CONFLICT (order_id) WHERE status = 'pending' DO NOTHING;
  IF FOUND THEN
    PERFORM public.notify_admins('admin_report', 'Reporte de mandado', p_reason);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.errand_add_report(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Hora límite: desde que se acepta, sin contar lo que el repartidor esperó a pedido del cliente.
CREATE OR REPLACE FUNCTION public.errand_deadline(p_order uuid) RETURNS timestamptz
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.assigned_at + make_interval(mins => t.max_minutes)
         + coalesce((SELECT coalesce(e.ended_at, now()) - e.started_at FROM public.errand_extras e
                     WHERE e.order_id = o.id AND e.started_at IS NOT NULL), interval '0')
  FROM public.orders o JOIN public.errand_types t ON t.id = o.errand_type
  WHERE o.id = p_order
$$;
REVOKE ALL ON FUNCTION public.errand_deadline(uuid) FROM PUBLIC, anon, authenticated;

-- Recorrido del mandado. Antes de aceptar, el repartidor no ve direcciones.
CREATE OR REPLACE FUNCTION public.errand_trip(p_order uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  who text := public.errand_party(p_order);
BEGIN
  IF who IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'role', who, 'status', o.status, 'started_at', o.started_at,
      'min_fee', coalesce(o.errand_min_fee, t.min_fee),
      'max_minutes', t.max_minutes,
      'deadline', public.errand_deadline(o.id),
      'cancel_requested_at', o.cancel_requested_at,
      'reported', EXISTS (SELECT 1 FROM public.errand_reports r WHERE r.order_id = o.id),
      'stops', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'position', s.position, 'place', s.place, 'done', s.done_at IS NOT NULL,
          'address', CASE WHEN who = 'offered' THEN NULL ELSE s.address END) ORDER BY s.position)
        FROM public.errand_stops s WHERE s.order_id = o.id), '[]'::jsonb))
    FROM public.orders o JOIN public.errand_types t ON t.id = o.errand_type
    WHERE o.id = p_order);
END $$;
REVOKE ALL ON FUNCTION public.errand_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_trip(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.cancel_errand(uuid, text);
CREATE OR REPLACE FUNCTION public.cancel_errand(p_order_id uuid, p_reason text, p_code text DEFAULT NULL) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
  r public.errand_cancel_reasons;
  note text;
  idle_since timestamptz;
BEGIN
  SELECT kind, client_id, driver_id, status, started_at, advance_collected_at INTO o
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'errand' OR o.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF o.status NOT IN ('accepted', 'assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Ya no puedes cancelar este mandado';
  END IF;
  note := nullif(btrim(coalesce(p_reason, '')), '');

  IF o.status = 'accepted' OR (o.status = 'assigned' AND o.started_at IS NULL AND o.advance_collected_at IS NULL) THEN
    IF note IS NULL THEN
      RAISE EXCEPTION 'Indica el motivo';
    END IF;
  ELSE
    SELECT * INTO r FROM public.errand_cancel_reasons WHERE code = p_code AND active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El repartidor ya comenzó: elige un motivo válido para cancelar';
    END IF;
    note := r.label || coalesce(': ' || note, '');
    -- Con tu dinero en manos del repartidor, o por otro motivo, decide el administrador.
    IF o.advance_collected_at IS NOT NULL OR r.rule = 'review' THEN
      PERFORM public.errand_add_report(p_order_id, o.driver_id, r.label, note);
      RETURN 'review';
    END IF;
    IF r.rule = 'overdue' AND now() <= public.errand_deadline(p_order_id) THEN
      RAISE EXCEPTION 'Aún no se cumple el tiempo máximo del mandado';
    ELSIF r.rule = 'no_activity' THEN
      SELECT greatest(o.started_at, max(done_at)) INTO idle_since FROM public.errand_stops WHERE order_id = p_order_id;
      IF now() < idle_since + make_interval(mins => public.platform_setting('errand_no_response_minutes')::int) THEN
        RAISE EXCEPTION 'Aún no puedes usar este motivo: deben pasar % minutos sin avances del repartidor',
          public.platform_setting('errand_no_response_minutes')::int;
      END IF;
    ELSIF r.rule = 'mutual' THEN
      PERFORM set_config('coco.errand_action', 'on', true);
      UPDATE public.orders SET cancel_requested_at = now() WHERE id = p_order_id;
      PERFORM set_config('coco.errand_action', 'off', true);
      PERFORM public.send_push(ARRAY[o.driver_id], 'El cliente pide cancelar', 'Confirma o rechaza la cancelación del mandado.',
        jsonb_build_object('type', 'errand_cancel_request', 'orderId', p_order_id));
      RETURN 'requested';
    END IF;
    PERFORM public.errand_add_report(p_order_id, o.driver_id, r.label, note);
  END IF;

  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'client', cancellation_reason = left(note, 200)
  WHERE id = p_order_id;
  PERFORM set_config('coco.errand_action', 'off', true);
  RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.cancel_errand(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_errand(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_errand_cancel_respond(p_order uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
BEGIN
  SELECT kind, client_id, driver_id, status, cancel_requested_at INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'errand' OR o.driver_id IS DISTINCT FROM auth.uid()
     OR o.status NOT IN ('assigned', 'in_transit') OR o.cancel_requested_at IS NULL THEN
    RAISE EXCEPTION 'No hay una cancelación por responder';
  END IF;
  PERFORM set_config('coco.errand_action', 'on', true);
  IF p_accept THEN
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'client',
      cancellation_reason = 'De común acuerdo', cancel_requested_at = NULL WHERE id = p_order;
  ELSE
    UPDATE public.orders SET cancel_requested_at = NULL WHERE id = p_order;
  END IF;
  PERFORM set_config('coco.errand_action', 'off', true);
  PERFORM public.send_push(ARRAY[o.client_id],
    CASE WHEN p_accept THEN 'Mandado cancelado' ELSE 'Cancelación rechazada' END,
    CASE WHEN p_accept THEN 'El repartidor aceptó cancelar.' ELSE 'El repartidor no aceptó cancelar.' END,
    jsonb_build_object('type', 'errand_cancel_response', 'orderId', p_order));
END $$;
REVOKE ALL ON FUNCTION public.driver_errand_cancel_respond(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_errand_cancel_respond(uuid, boolean) TO authenticated;

-- «Nunca me lo entregó»: sin PIN, el repartidor puede marcar entregado sin haber llegado.
CREATE OR REPLACE FUNCTION public.client_report_errand(p_order uuid, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o record;
BEGIN
  SELECT kind, client_id, driver_id, status, delivered_at INTO o FROM public.orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.kind <> 'errand' OR o.client_id IS DISTINCT FROM auth.uid() OR o.driver_id IS NULL
     OR o.status <> 'delivered' OR o.delivered_at < now() - interval '48 hours' THEN
    RAISE EXCEPTION 'Ya no puedes reportar este mandado';
  END IF;
  IF char_length(btrim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'Cuéntanos qué pasó (mínimo 10 caracteres)';
  END IF;
  IF EXISTS (SELECT 1 FROM public.errand_reports WHERE order_id = p_order) THEN
    RAISE EXCEPTION 'Este mandado ya fue reportado';
  END IF;
  PERFORM public.errand_add_report(p_order, o.driver_id, 'Nunca me lo entregó', p_note);
END $$;
REVOKE ALL ON FUNCTION public.client_report_errand(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_report_errand(uuid, text) TO authenticated;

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
  SELECT x.id, 'errand'::text, x.order_id, coalesce(d.name, 'Repartidor')::text, o.client_name::text, x.note, NULL::text, x.created_at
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
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'Cancelado por soporte'
    WHERE id = r.order_id AND status IN ('accepted', 'assigned', 'in_transit');
    PERFORM set_config('coco.errand_action', 'off', true);
  END IF;
  PERFORM public.admin_log('errand_report', 'order', r.order_id::text, jsonb_build_object('cancel', p_cancel));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_resolve_errand_report(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_errand_report(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_save_cancel_reason(p_code text, p_label text, p_rule text, p_position integer, p_active boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  INSERT INTO public.errand_cancel_reasons (code, label, rule, position, active)
  VALUES (p_code, btrim(p_label), p_rule, p_position, p_active)
  ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, rule = EXCLUDED.rule, position = EXCLUDED.position, active = EXCLUDED.active;
  PERFORM public.admin_log('cancel_reason', 'setting', p_code, jsonb_build_object('rule', p_rule, 'active', p_active));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_save_cancel_reason(text, text, text, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_save_cancel_reason(text, text, text, integer, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
