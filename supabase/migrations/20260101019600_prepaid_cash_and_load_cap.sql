-- 1. El repartidor independiente puede pagarle el pedido al negocio al recogerlo y quedarse con todo el cobro
--    al cliente («Yo lo pago y cobro al entregar»). Usa las mismas marcas de la rendición, antes de entregar.
-- 2. Tope de pedidos a la vez para repartidores independientes (app-admin → Ajustes). Mandados y pedidos no se
--    mezclan: con un mandado en curso no se toma nada más, y con pedidos en curso no se toman mandados.
-- 3. El repartidor puede rechazar una oferta: se le oculta solo a él.

-- ---------- 1. Pago por adelantado ----------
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
      AND kind = 'business' AND fulfillment = 'delivery' AND payment_method = 'cash' AND total > driver_fee
      -- Entregado y cobrado, o por adelantado al recoger.
      AND ((status = 'delivered' AND payment_status = 'paid') OR status = 'assigned')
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
    WHERE id = ANY (p_orders) AND driver_type = 'independent' AND kind = 'business' AND total > driver_fee
      -- Entregado y cobrado, o un adelanto que el repartidor ya marcó.
      AND ((status = 'delivered' AND payment_status = 'paid')
        OR (status IN ('assigned', 'in_transit') AND cash_handed_at IS NOT NULL))
      AND cash_confirmed_at IS NULL AND cash_report_open_at IS NULL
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
         o.cash_handed_at, o.cash_confirmed_at, o.cash_report_open_at INTO ord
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
  IF ord.kind <> 'business' OR ord.driver_type IS DISTINCT FROM 'independent' OR ord.total <= ord.driver_fee
     OR ord.cash_confirmed_at IS NOT NULL
     OR NOT ((ord.status = 'delivered' AND ord.payment_status = 'paid')
          OR (ord.status IN ('assigned', 'in_transit') AND ord.cash_handed_at IS NOT NULL)) THEN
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

CREATE OR REPLACE FUNCTION public.app_admin_resolve_cash_report(p_id uuid, p_settled boolean, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  rep record;
  ord record;
  delivered boolean;
BEGIN
  PERFORM public.assert_admin();
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Escribe la nota de la resolución';
  END IF;
  SELECT * INTO rep FROM public.cash_reports WHERE id = p_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El reporte ya fue resuelto';
  END IF;
  SELECT o.business_id, o.driver_id, o.status INTO ord FROM public.orders o WHERE o.id = rep.order_id;
  delivered := ord.status = 'delivered';

  UPDATE public.cash_reports
  SET status = CASE WHEN p_settled THEN 'settled' ELSE 'dismissed' END, admin_note = btrim(p_note), resolved_at = now()
  WHERE id = p_id;
  PERFORM set_config('coco.cash_action', 'on', true);
  -- Cancelado o con otro repartidor: el reporte es de una devolución y las marcas del pedido ya no le tocan.
  UPDATE public.orders
  SET cash_report_open_at = NULL,
      cash_handed_at = CASE WHEN p_settled THEN coalesce(cash_handed_at, now())
                            WHEN delivered THEN cash_handed_at END,
      cash_confirmed_at = CASE WHEN p_settled THEN now() ELSE cash_confirmed_at END
  WHERE id = rep.order_id AND status IN ('assigned', 'in_transit', 'delivered')
    AND (rep.reporter_role = 'business' OR driver_id = rep.reporter_id);
  PERFORM set_config('coco.cash_action', 'off', true);

  PERFORM public.admin_log(CASE WHEN p_settled THEN 'cash_report_settled' ELSE 'cash_report_dismissed' END,
                           'cash_report', p_id::text, jsonb_build_object('order', rep.order_id, 'note', p_note));
  PERFORM public.send_push(
    array_cat(public.business_notify_targets(ord.business_id, 'drivers'), ARRAY[rep.reporter_id, ord.driver_id]),
    'Reporte de efectivo revisado',
    'El administrador revisó el reporte: ' || left(btrim(p_note), 150),
    jsonb_build_object('type', 'cash_report_resolved', 'orderId', rep.order_id)
  );
END $$;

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
  LEFT JOIN public.users d ON d.id = CASE WHEN r.reporter_role = 'driver' THEN r.reporter_id ELSE o.driver_id END
  WHERE p_status IS NULL OR r.status = p_status
  ORDER BY CASE WHEN r.status = 'open' THEN r.created_at END ASC NULLS LAST,
           coalesce(r.resolved_at, r.created_at) DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

-- Pagado por adelantado y el pedido se cancela o cambia de repartidor (cliente, negocio, admin o tarea
-- automática): no se bloquea; se abre un reporte para que admin vigile la devolución.
CREATE OR REPLACE FUNCTION public.orders_prepaid_refund() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  due text := '$' || to_char(OLD.total - OLD.driver_fee, 'FM999990.00');
BEGIN
  INSERT INTO public.cash_reports (order_id, reporter_id, reporter_role, kind, note)
  VALUES (OLD.id, OLD.driver_id, 'driver', 'other',
          'Pagó ' || due || ' por adelantado y el pedido se canceló o cambió de repartidor. El negocio debe devolverlo.')
  ON CONFLICT DO NOTHING;
  -- El pedido queda limpio para el siguiente repartidor.
  NEW.cash_handed_at := NULL;
  NEW.cash_confirmed_at := NULL;
  NEW.cash_report_open_at := NULL;
  PERFORM public.send_push(
    array_cat(public.business_notify_targets(OLD.business_id, 'drivers'), ARRAY[OLD.driver_id]),
    'Devolver efectivo',
    'Pedido cancelado o reasignado: el negocio debe devolver ' || due || ' al repartidor.',
    jsonb_build_object('type', 'cash_report', 'orderId', OLD.id));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_prepaid_refund() FROM PUBLIC, anon, authenticated;
-- «zz»: después de orders_cash_guard, que impide tocar las marcas desde la app.
DROP TRIGGER IF EXISTS orders_zz_prepaid_refund ON public.orders;
CREATE TRIGGER orders_zz_prepaid_refund BEFORE UPDATE OF status, driver_id ON public.orders
  FOR EACH ROW WHEN (OLD.kind = 'business' AND OLD.cash_handed_at IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
                     AND (NEW.status = 'cancelled' OR NEW.driver_id IS DISTINCT FROM OLD.driver_id))
  EXECUTE FUNCTION public.orders_prepaid_refund();

-- ---------- 2. Tope de pedidos a la vez (independientes) ----------
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('driver_max_active_orders', 2, 'Con estos pedidos en curso, a un repartidor independiente no se le ofrecen más (0 = sin tope). Los mandados van aparte: de uno en uno',
   'Pedidos a la vez', 'int', 0, 10)
ON CONFLICT (key) DO NOTHING;

-- ¿Puede tomar algo de este tipo? Un programado para más tarde todavía no lo ocupa.
CREATE OR REPLACE FUNCTION public.driver_blocked(p_driver uuid, p_kind text, p_except uuid DEFAULT NULL) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH busy AS (
    SELECT count(*) FILTER (WHERE o.kind = 'errand') AS errands, count(*) FILTER (WHERE o.kind = 'business') AS orders
    FROM public.orders o
    WHERE o.driver_id = p_driver AND o.status IN ('assigned', 'in_transit') AND o.id IS DISTINCT FROM p_except
      AND (o.scheduled_for IS NULL OR o.scheduled_for <= now() + interval '2 hours')
  )
  SELECT errands > 0
    OR (p_kind = 'errand' AND orders > 0)
    OR (p_kind = 'business' AND coalesce(public.platform_setting('driver_max_active_orders'), 0) > 0
        AND orders >= public.platform_setting('driver_max_active_orders'))
  FROM busy
$$;
REVOKE ALL ON FUNCTION public.driver_blocked(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- Con un mandado o con el tope de pedidos no cuenta como disponible.
CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = u.id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  WHERE public.has_role(u.id, 'driver')
    AND NOT public.driver_on_shift(u.id)
    AND NOT public.driver_blocked(u.id, 'business')
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;

ALTER TABLE public.order_offers ADD COLUMN IF NOT EXISTS rejected_at timestamptz;

-- Toda oferta (nueva o reabierta) pasa por aquí: ni las que rechazó ni las que hoy no puede tomar.
CREATE OR REPLACE FUNCTION public.order_offers_driver_filter() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.order_offers f
             WHERE f.order_id = NEW.order_id AND f.driver_id = NEW.driver_id AND f.rejected_at IS NOT NULL)
     OR public.driver_blocked(NEW.driver_id, (SELECT o.kind FROM public.orders o WHERE o.id = NEW.order_id)) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_offers_driver_filter() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS order_offers_01_driver ON public.order_offers;
CREATE TRIGGER order_offers_01_driver BEFORE INSERT ON public.order_offers
  FOR EACH ROW EXECUTE FUNCTION public.order_offers_driver_filter();

CREATE OR REPLACE FUNCTION public.driver_reject_offer(p_order_id uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.order_offers SET rejected_at = now(), expires_at = now()
  WHERE order_id = p_order_id AND driver_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.driver_reject_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_reject_offer(uuid) TO authenticated;

-- Cubre toda forma de tomar un pedido como independiente (aceptar, contraoferta aceptada), aun con ofertas previas.
CREATE OR REPLACE FUNCTION public.orders_load_cap() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  -- Dos aceptaciones a la vez del mismo repartidor no pueden pasar las dos.
  PERFORM pg_advisory_xact_lock(hashtextextended('driver_load:' || NEW.driver_id::text, 0));
  IF public.driver_blocked(NEW.driver_id, NEW.kind, NEW.id) THEN
    RAISE EXCEPTION 'El repartidor no puede tomarlo ahora: tiene pedidos o un mandado en curso';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_load_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_load_cap ON public.orders;
CREATE TRIGGER orders_load_cap BEFORE UPDATE OF driver_id ON public.orders
  FOR EACH ROW WHEN (NEW.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id
                     AND NEW.driver_type = 'independent')
  EXECUTE FUNCTION public.orders_load_cap();

-- Al tomar uno se cierran las ofertas que ya no puede aceptar.
CREATE OR REPLACE FUNCTION public.orders_close_blocked_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.order_offers f SET expires_at = now()
  FROM public.orders o
  WHERE o.id = f.order_id AND f.driver_id = NEW.driver_id AND f.order_id <> NEW.id AND f.expires_at > now()
    AND public.driver_blocked(NEW.driver_id, o.kind);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.orders_close_blocked_offers() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_close_blocked_offers ON public.orders;
CREATE TRIGGER orders_close_blocked_offers AFTER UPDATE OF driver_id ON public.orders
  FOR EACH ROW WHEN (NEW.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id
                     AND NEW.driver_type = 'independent')
  EXECUTE FUNCTION public.orders_close_blocked_offers();

-- Al desocuparse vuelve a recibir lo que sigue abierto (si no, un mandado esperaría a que se reconecte).
CREATE OR REPLACE FUNCTION public.orders_reoffer_freed_driver() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.offer_open_orders_to_driver(OLD.driver_id);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.orders_reoffer_freed_driver() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_reoffer_freed_driver ON public.orders;
CREATE TRIGGER orders_reoffer_freed_driver AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
                     AND NEW.status IN ('delivered', 'cancelled'))
  EXECUTE FUNCTION public.orders_reoffer_freed_driver();

-- ---------- 4. El recorrido guardado no muestra a otros clientes ----------
-- Cada punto del GPS se anota en todos los pedidos que lleva el repartidor: si se cruzaron dos, la línea de uno pasa
-- por la casa del otro. En ese caso cliente y negocio ven solo las paradas (admin conserva los puntos).
DO $do$
DECLARE
  src text := pg_get_functiondef('public.orders_route_snapshot()'::regprocedure);
  fixed text;
BEGIN
  fixed := replace(src, 'IF NEW.kind = ''errand'' THEN',
    'IF EXISTS (SELECT 1 FROM public.orders x WHERE x.driver_id = NEW.driver_id AND x.id <> NEW.id
               AND x.assigned_at <= now()
               AND coalesce(x.delivered_at, x.auto_closed_at,
                            CASE WHEN x.status IN (''assigned'', ''in_transit'') THEN now() ELSE x.updated_at END) > NEW.assigned_at) THEN
    trail := ''[]''::jsonb;
  END IF;

  IF NEW.kind = ''errand'' THEN');
  IF fixed = src THEN
    RAISE EXCEPTION 'No se pudo ajustar orders_route_snapshot';
  END IF;
  EXECUTE fixed;
END $do$;

NOTIFY pgrst, 'reload schema';
