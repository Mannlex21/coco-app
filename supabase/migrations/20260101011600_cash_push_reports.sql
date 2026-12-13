-- Rendicion del efectivo, parte 2: avisos push y reportes de dinero que revisa el administrador.
--   * El repartidor marca "entregue el efectivo" -> avisa al negocio. El negocio confirma -> avisa al repartidor.
--   * Cualquiera de los dos puede reportar un problema de dinero (monto distinto, no se entrego / no se recibio).
--     El reporte NO cierra ni cambia el pedido: deja la rendicion "en revision" (orders.cash_report_open_at) y
--     mientras tanto ninguno de los dos puede marcarla ni confirmarla. El administrador la resuelve:
--       - la da por entregada (cierra la rendicion), o
--       - la desestima y la rendicion vuelve a quedar abierta.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cash_report_open_at timestamptz;

CREATE TABLE IF NOT EXISTS public.cash_reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  reporter_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reporter_role text NOT NULL CHECK (reporter_role IN ('driver', 'business')),
  kind          text NOT NULL CHECK (kind IN ('amount_differs', 'no_cash', 'other')),
  note          text CHECK (note IS NULL OR char_length(note) <= 300),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled', 'dismissed')),
  admin_note    text,
  resolved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- Un solo reporte abierto por pedido: el administrador revisa el caso completo.
CREATE UNIQUE INDEX IF NOT EXISTS cash_reports_one_open_idx ON public.cash_reports (order_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS cash_reports_status_idx ON public.cash_reports (status, created_at);
-- Sin politicas: solo se lee y escribe por las funciones de abajo (security definer).
ALTER TABLE public.cash_reports ENABLE ROW LEVEL SECURITY;

-- Las marcas de efectivo solo cambian por las funciones de esta rendicion.
CREATE OR REPLACE FUNCTION public.orders_cash_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND current_setting('coco.cash_action', true) IS DISTINCT FROM 'on'
     AND (NEW.cash_handed_at IS DISTINCT FROM OLD.cash_handed_at
          OR NEW.cash_confirmed_at IS DISTINCT FROM OLD.cash_confirmed_at
          OR NEW.cash_report_open_at IS DISTINCT FROM OLD.cash_report_open_at) THEN
    RAISE EXCEPTION 'La entrega del efectivo se registra desde su pantalla';
  END IF;
  RETURN NEW;
END $$;

-- ---------- El repartidor marca el efectivo como entregado (avisa al negocio) ----------
CREATE OR REPLACE FUNCTION public.driver_hand_cash(p_orders uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
  amount numeric;
  biz uuid;
  first_order uuid;
  biz_count integer;
  driver_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede hacer esto';
  END IF;
  SELECT count(DISTINCT business_id) INTO biz_count FROM public.orders WHERE id = ANY (p_orders);
  IF biz_count > 1 THEN
    RAISE EXCEPTION 'Entrega el efectivo de un negocio a la vez';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders WHERE id = ANY (p_orders) AND cash_report_open_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Un pedido está en revisión por un reporte de dinero: espera la respuesta del administrador';
  END IF;

  PERFORM set_config('coco.cash_action', 'on', true);
  WITH u AS (
    UPDATE public.orders SET cash_handed_at = now()
    WHERE id = ANY (p_orders) AND driver_id = auth.uid() AND driver_type = 'independent'
      AND kind = 'business' AND status = 'delivered' AND payment_status = 'paid' AND total > driver_fee
      AND cash_handed_at IS NULL AND cash_confirmed_at IS NULL AND cash_report_open_at IS NULL
    RETURNING id, business_id, total - driver_fee AS due
  )
  SELECT count(*), coalesce(sum(due), 0), (array_agg(business_id))[1], (array_agg(id))[1]
  INTO n, amount, biz, first_order FROM u;
  PERFORM set_config('coco.cash_action', 'off', true);

  IF n > 0 THEN
    SELECT name INTO driver_name FROM public.users WHERE id = auth.uid();
    PERFORM public.send_push(
      public.business_notify_targets(biz, 'drivers'),
      'Efectivo por confirmar',
      coalesce(driver_name, 'Un repartidor') || ' dice que te entregó $' || to_char(amount, 'FM999990.00')
        || ' (' || n || CASE WHEN n = 1 THEN ' pedido' ELSE ' pedidos' END || ')',
      jsonb_build_object('type', 'cash_handed', 'orderId', first_order)
    );
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.driver_hand_cash(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_hand_cash(uuid[]) TO authenticated;

-- ---------- El negocio confirma que recibio el efectivo (avisa al repartidor) ----------
CREATE OR REPLACE FUNCTION public.business_confirm_cash(p_orders uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
  amount numeric;
  drv uuid;
  first_order uuid;
  biz_name text;
  r record;
BEGIN
  FOR r IN SELECT DISTINCT business_id FROM public.orders WHERE id = ANY (p_orders) LOOP
    IF NOT public.has_business_permission(r.business_id, 'orders_advance') THEN
      RAISE EXCEPTION 'No tienes permiso para confirmar el efectivo';
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.orders WHERE id = ANY (p_orders) AND cash_report_open_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Un pedido está en revisión por un reporte de dinero: espera la respuesta del administrador';
  END IF;

  PERFORM set_config('coco.cash_action', 'on', true);
  WITH u AS (
    UPDATE public.orders SET cash_handed_at = coalesce(cash_handed_at, now()), cash_confirmed_at = now()
    WHERE id = ANY (p_orders) AND driver_type = 'independent' AND kind = 'business' AND status = 'delivered'
      AND payment_status = 'paid' AND total > driver_fee AND cash_confirmed_at IS NULL AND cash_report_open_at IS NULL
      AND public.has_business_permission(business_id, 'orders_advance')
    RETURNING id, driver_id, business_id, total - driver_fee AS due
  )
  SELECT count(*), coalesce(sum(due), 0), (array_agg(driver_id))[1], (array_agg(id))[1],
         (SELECT b.name FROM public.businesses b WHERE b.id = (array_agg(u.business_id))[1])
  INTO n, amount, drv, first_order, biz_name FROM u;
  PERFORM set_config('coco.cash_action', 'off', true);

  IF n > 0 AND drv IS NOT NULL THEN
    PERFORM public.send_push(
      ARRAY[drv], 'Efectivo confirmado',
      coalesce(biz_name, 'El negocio') || ' confirmó que recibió $' || to_char(amount, 'FM999990.00'),
      jsonb_build_object('type', 'cash_confirmed', 'orderId', first_order)
    );
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.business_confirm_cash(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_confirm_cash(uuid[]) TO authenticated;

-- ---------- Reportar un problema de dinero ----------
CREATE OR REPLACE FUNCTION public.report_cash_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  who text;
  label text;
  note text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  SELECT o.id, o.business_id, o.driver_id, o.status, o.kind, o.driver_type, o.payment_status, o.total, o.driver_fee,
         o.cash_confirmed_at, o.cash_report_open_at INTO ord
  FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.driver_id = auth.uid() AND public.is_driver() THEN
    who := 'driver';
  ELSIF public.has_business_permission(ord.business_id, 'orders_advance') THEN
    who := 'business';
  ELSE
    RAISE EXCEPTION 'No tienes acceso a este pedido';
  END IF;
  IF ord.kind <> 'business' OR ord.driver_type <> 'independent' OR ord.status <> 'delivered'
     OR ord.payment_status <> 'paid' OR ord.total <= ord.driver_fee OR ord.cash_confirmed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Este pedido no tiene efectivo pendiente de entregar';
  END IF;
  IF ord.cash_report_open_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ya hay un reporte abierto de este pedido: el administrador lo está revisando';
  END IF;
  IF p_kind NOT IN ('amount_differs', 'no_cash', 'other') THEN
    RAISE EXCEPTION 'Tipo de problema no válido';
  END IF;
  IF p_kind = 'other' AND note IS NULL THEN
    RAISE EXCEPTION 'Describe el problema';
  END IF;

  INSERT INTO public.cash_reports (order_id, reporter_id, reporter_role, kind, note)
  VALUES (p_order_id, auth.uid(), who, p_kind, note);
  PERFORM set_config('coco.cash_action', 'on', true);
  UPDATE public.orders SET cash_report_open_at = now() WHERE id = p_order_id;
  PERFORM set_config('coco.cash_action', 'off', true);

  label := CASE p_kind
    WHEN 'amount_differs' THEN 'El monto del efectivo no coincide'
    WHEN 'no_cash' THEN CASE WHEN who = 'driver' THEN 'Dice que ya entregó el efectivo y no se lo reconocen'
                             ELSE 'Dice que no recibió el efectivo' END
    ELSE 'Problema con el efectivo'
  END;
  PERFORM public.send_push(
    CASE WHEN who = 'driver' THEN public.business_notify_targets(ord.business_id, 'drivers') ELSE ARRAY[ord.driver_id] END,
    'Reporte de efectivo',
    label || coalesce(': ' || left(note, 100), '') || '. El administrador lo revisará.',
    jsonb_build_object('type', 'cash_report', 'orderId', p_order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.report_cash_problem(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_cash_problem(uuid, text, text) TO authenticated;

-- ---------- Administracion ----------
CREATE OR REPLACE FUNCTION public.app_admin_cash_reports(p_status text DEFAULT 'open', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE (
    report_id uuid, order_id uuid, business_name text, driver_name text, reporter_role text, kind text, note text,
    cash_due numeric, driver_fee numeric, total numeric, cash_handed_at timestamptz, delivered_at timestamptz,
    status text, admin_note text, created_at timestamptz, resolved_at timestamptz
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, r.order_id, b.name::text, d.name::text, r.reporter_role::text, r.kind::text, r.note::text,
         greatest(o.total - o.driver_fee, 0)::numeric, o.driver_fee::numeric, o.total::numeric,
         o.cash_handed_at, o.delivered_at, r.status::text, r.admin_note::text, r.created_at, r.resolved_at
  FROM public.cash_reports r
  JOIN public.orders o ON o.id = r.order_id
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  WHERE p_status IS NULL OR r.status = p_status
  ORDER BY CASE WHEN r.status = 'open' THEN r.created_at END ASC NULLS LAST,
           coalesce(r.resolved_at, r.created_at) DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_cash_reports(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_cash_reports(text, integer, integer) TO authenticated;

-- p_settled = true: el efectivo si se entrego (cierra la rendicion). false: no procede y la rendicion vuelve a abrirse.
CREATE OR REPLACE FUNCTION public.app_admin_resolve_cash_report(p_id uuid, p_settled boolean, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  rep record;
  ord record;
BEGIN
  PERFORM public.assert_admin();
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Escribe la nota de la resolución';
  END IF;
  SELECT * INTO rep FROM public.cash_reports WHERE id = p_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El reporte ya fue resuelto';
  END IF;
  SELECT o.business_id, o.driver_id INTO ord FROM public.orders o WHERE o.id = rep.order_id;

  UPDATE public.cash_reports
  SET status = CASE WHEN p_settled THEN 'settled' ELSE 'dismissed' END, admin_note = btrim(p_note), resolved_at = now()
  WHERE id = p_id;
  PERFORM set_config('coco.cash_action', 'on', true);
  UPDATE public.orders
  SET cash_report_open_at = NULL,
      cash_handed_at = CASE WHEN p_settled THEN coalesce(cash_handed_at, now()) ELSE cash_handed_at END,
      cash_confirmed_at = CASE WHEN p_settled THEN now() ELSE cash_confirmed_at END
  WHERE id = rep.order_id;
  PERFORM set_config('coco.cash_action', 'off', true);

  PERFORM public.admin_log(CASE WHEN p_settled THEN 'cash_report_settled' ELSE 'cash_report_dismissed' END,
                           'cash_report', p_id::text, jsonb_build_object('order', rep.order_id, 'note', p_note));
  PERFORM public.send_push(
    array_cat(public.business_notify_targets(ord.business_id, 'drivers'), ARRAY[ord.driver_id]),
    'Reporte de efectivo revisado',
    CASE WHEN p_settled THEN 'El administrador cerró la cuenta del efectivo de este pedido.'
         ELSE 'El administrador revisó el reporte: el efectivo sigue pendiente de entregarse.' END || ' ' || left(btrim(p_note), 100),
    jsonb_build_object('type', 'cash_report_resolved', 'orderId', rep.order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.app_admin_resolve_cash_report(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_cash_report(uuid, boolean, text) TO authenticated;
