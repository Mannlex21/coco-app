-- Limite de pedidos en curso, aviso al repartidor propio y funciones de administracion.
--
-- Limite de pedidos en curso por repartidor:
--   * business_drivers.max_active_orders: lo fija el dueno para cada repartidor propio y manda
--     mientras el repartidor esta en turno con ese negocio (pick_auto_driver).
--   * driver_availability.independent_max_orders: lo fija el propio repartidor y manda cuando
--     trabaja como independiente, es decir, fuera de turno (available_independents y
--     accept_independent_order). En turno con un negocio este valor se ignora.
-- La asignacion manual del dueno no se limita: es una decision explicita suya.

ALTER TABLE public.business_drivers
  ADD COLUMN IF NOT EXISTS max_active_orders integer NOT NULL DEFAULT 1
    CONSTRAINT business_drivers_max_active_orders_check CHECK (max_active_orders BETWEEN 1 AND 10);
ALTER TABLE public.driver_availability
  ADD COLUMN IF NOT EXISTS independent_max_orders integer NOT NULL DEFAULT 1
    CONSTRAINT driver_availability_independent_max_check CHECK (independent_max_orders BETWEEN 1 AND 5);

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
    -- Limite que fija el dueno para este repartidor (se ignora el del modo independiente).
    AND (SELECT count(*) FROM public.orders o
          WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')) < bd.max_active_orders
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = u.id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  WHERE u.role = 'driver' AND u.status <> 'suspended'
    -- Fuera de turno manda el limite que fija el propio repartidor.
    AND (SELECT count(*) FROM public.orders o
          WHERE o.driver_id = u.id AND o.status IN ('assigned', 'in_transit')) < a.independent_max_orders
    AND NOT public.driver_on_shift(u.id)
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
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
  IF (
    SELECT count(*) FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) >= (
    SELECT independent_max_orders FROM public.driver_availability WHERE driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Llegaste a tu límite de pedidos en curso';
  END IF;

  SELECT o.business_id, o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers
    WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'La oferta venció';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Repartidor asignado',
    driver_name || ' tomó el pedido',
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

-- ---------- El dueno edita pausa, horario y limite ----------
DROP FUNCTION IF EXISTS public.update_business_driver(uuid, boolean, jsonb);
CREATE FUNCTION public.update_business_driver(
  p_link_id uuid, p_paused boolean, p_schedule jsonb, p_max_active_orders integer DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
BEGIN
  SELECT business_id INTO biz FROM public.business_drivers WHERE id = p_link_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repartidor no encontrado';
  END IF;
  IF NOT public.is_business_owner(biz) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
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
  IF p_max_active_orders IS NOT NULL AND p_max_active_orders NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'El límite debe estar entre 1 y 10';
  END IF;
  -- NULL en el limite = no cambiarlo.
  UPDATE public.business_drivers
  SET paused = p_paused, schedule = p_schedule,
      max_active_orders = coalesce(p_max_active_orders, max_active_orders)
  WHERE id = p_link_id;
END $$;
REVOKE ALL ON FUNCTION public.update_business_driver(uuid, boolean, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_business_driver(uuid, boolean, jsonb, integer) TO authenticated;

-- ---------- Aviso push al repartidor propio cuando cambian sus condiciones ----------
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
  IF NEW.max_active_orders IS DISTINCT FROM OLD.max_active_orders THEN
    changes := changes || ('fijó tu límite en ' || NEW.max_active_orders
      || CASE WHEN NEW.max_active_orders = 1 THEN ' pedido' ELSE ' pedidos' END);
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
CREATE TRIGGER business_drivers_notify_changes AFTER UPDATE OF paused, schedule, max_active_orders
  ON public.business_drivers
  FOR EACH ROW
  WHEN (
    OLD.status = 'active' AND NEW.status = 'active' AND (
      NEW.paused IS DISTINCT FROM OLD.paused
      OR NEW.schedule IS DISTINCT FROM OLD.schedule
      OR NEW.max_active_orders IS DISTINCT FROM OLD.max_active_orders
    )
  )
  EXECUTE FUNCTION public.business_drivers_notify_changes();

-- =========================================================================================
-- Administracion (sin interfaz por ahora): funciones para el SQL Editor de Supabase.
-- Solo las ejecutan postgres / service_role; ningun usuario de las apps puede llamarlas.
-- Ejemplos:
--   select * from public.admin_pending_settlements();
--   select public.admin_review_settlement('<id>', true, null);
--   select public.admin_set_user_status('<user_id>', 'suspended');
--   select * from public.admin_pending_businesses();
--   select public.admin_set_business_status('<business_id>', 'active');
-- =========================================================================================
ALTER TABLE public.driver_settlements
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

CREATE OR REPLACE FUNCTION public.admin_pending_settlements()
RETURNS TABLE (
  id uuid, driver_id uuid, driver_name text, driver_phone text, week_start date,
  deliveries integer, amount numeric, receipt_url text, submitted_at timestamptz
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT s.id, s.driver_id, u.name, u.phone, s.week_start, s.deliveries, s.amount, s.receipt_url, s.created_at
  FROM public.driver_settlements s JOIN public.users u ON u.id = s.driver_id
  WHERE s.status = 'pending_review'
  ORDER BY s.created_at
$$;

-- Aprueba o rechaza un comprobante y avisa al repartidor. Rechazar exige un motivo.
CREATE OR REPLACE FUNCTION public.admin_review_settlement(p_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  s public.driver_settlements;
BEGIN
  IF NOT p_approve AND (p_note IS NULL OR btrim(p_note) = '') THEN
    RAISE EXCEPTION 'Indica el motivo del rechazo';
  END IF;
  UPDATE public.driver_settlements
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_at = now()
  WHERE id = p_id AND status = 'pending_review'
  RETURNING * INTO s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El comprobante no existe o ya fue revisado';
  END IF;

  PERFORM public.send_push(
    ARRAY[s.driver_id],
    CASE WHEN p_approve THEN 'Pago aprobado' ELSE 'Comprobante rechazado' END,
    CASE WHEN p_approve
      THEN 'Recibimos tu pago de la semana del ' || to_char(s.week_start, 'DD/MM')
      ELSE 'Semana del ' || to_char(s.week_start, 'DD/MM') || ': ' || left(btrim(p_note), 120) END,
    jsonb_build_object('type', 'settlement_reviewed')
  );
END $$;

-- Suspende o reactiva una cuenta. Al suspender a un repartidor se le avisa; su app se bloquea
-- y expire_stale_drivers lo pone fuera de linea.
CREATE OR REPLACE FUNCTION public.admin_set_user_status(p_user_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'Estado no válido: usa active o suspended';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.users SET status = p_status WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado';
  END IF;
  PERFORM public.send_push(
    ARRAY[p_user_id],
    CASE WHEN p_status = 'suspended' THEN 'Cuenta suspendida' ELSE 'Cuenta reactivada' END,
    CASE WHEN p_status = 'suspended'
      THEN 'Tu cuenta fue suspendida. Contacta a soporte.'
      ELSE 'Ya puedes volver a usar la app.' END,
    jsonb_build_object('type', 'account_status')
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_pending_businesses()
RETURNS TABLE (id uuid, name text, address text, phone text, owner_id uuid, owner_name text, created_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT b.id, b.name, b.address, b.phone, b."ownerId", u.name, b."createdAt"
  FROM public.businesses b JOIN public.users u ON u.id = b."ownerId"
  WHERE b.status = 'pending_approval'
  ORDER BY b."createdAt"
$$;

-- Aprueba (active), suspende (suspended) o desactiva (inactive) un negocio y avisa al dueno.
-- Un negocio suspendido o inactivo queda cerrado (businesses_guard).
CREATE OR REPLACE FUNCTION public.admin_set_business_status(p_business_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz public.businesses;
BEGIN
  IF p_status NOT IN ('active', 'suspended', 'inactive') THEN
    RAISE EXCEPTION 'Estado no válido: usa active, suspended o inactive';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET status = p_status WHERE id = p_business_id RETURNING * INTO biz;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.send_push(
    ARRAY[biz."ownerId"],
    CASE p_status WHEN 'active' THEN 'Negocio aprobado' WHEN 'suspended' THEN 'Negocio suspendido' ELSE 'Negocio desactivado' END,
    CASE p_status WHEN 'active' THEN biz.name || ' ya puede recibir pedidos.'
      ELSE biz.name || ' dejó de recibir pedidos. Contacta a soporte.' END,
    jsonb_build_object('type', 'business_status')
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_pending_settlements() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_review_settlement(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_user_status(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_pending_businesses() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_business_status(uuid, text) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
