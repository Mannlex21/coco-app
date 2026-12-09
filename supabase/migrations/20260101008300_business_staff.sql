-- Trabajadores de un negocio (cuenta "trabajador"): el dueno los agrega con un codigo, como a los repartidores,
-- y decide con casillas que acciones puede hacer cada uno. Todo se valida en la base, no solo en la app.
--
--   * business_staff: vinculo negocio-cuenta (pending / active / suspended por el admin) con sus permisos y
--     los avisos (push) que recibe del negocio.
--   * has_business_permission(negocio, permiso): el dueno puede todo; un trabajador activo, solo lo marcado.
--     Reemplaza a is_business_owner en las politicas y funciones que un trabajador puede usar. Lo que sigue
--     siendo solo del dueno: datos bancarios, saldo con Coco, datos del negocio, borrar el negocio y el equipo.
--   * business_activity: quien hizo cada accion (pedidos, apartados, precios, abrir/cerrar, equipo).
--   * businesses.max_staff: tope de trabajadores por negocio (100), lo cambia el admin.

-- ---------- 1. Tablas ----------
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS max_staff integer NOT NULL DEFAULT 100;
ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_max_staff_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_max_staff_check CHECK (max_staff BETWEEN 0 AND 1000);

CREATE TABLE IF NOT EXISTS public.business_staff (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  permissions    jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(permissions) = 'object'),
  notify         jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(notify) = 'object'),
  suspended_note text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  accepted_at    timestamptz,
  UNIQUE (business_id, user_id)
);
CREATE INDEX IF NOT EXISTS business_staff_user_idx ON public.business_staff (user_id);
ALTER TABLE public.business_staff ENABLE ROW LEVEL SECURITY;

-- Codigos de un solo uso para vincularse como trabajador (sin politicas: solo las funciones).
CREATE TABLE IF NOT EXISTS public.staff_link_codes (
  code       text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS staff_link_codes_user_idx ON public.staff_link_codes (user_id);
ALTER TABLE public.staff_link_codes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.business_activity (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  actor_name  text,
  action      text NOT NULL,
  order_id    uuid,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_activity_biz_idx ON public.business_activity (business_id, created_at DESC);
ALTER TABLE public.business_activity ENABLE ROW LEVEL SECURITY;

-- ---------- 2. Permisos ----------
-- Dueno o trabajador activo (cuenta y rol de negocio sin suspender).
CREATE OR REPLACE FUNCTION public.is_business_member(bid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT public.is_business_owner(bid) OR EXISTS (
    SELECT 1 FROM public.business_staff s JOIN public.users u ON u.id = s.user_id
    WHERE s.business_id = bid AND s.user_id = auth.uid() AND s.status = 'active'
      AND coalesce(u.status, 'active') <> 'suspended' AND public.has_role(auth.uid(), 'business')
  )
$$;

-- Permisos: orders_view, orders_respond, orders_advance, orders_assign, orders_cancel, deposit_manage,
-- client_report, catalog_view, catalog_edit, prices_edit, business_toggle, hours_edit, sales_view,
-- reviews_view, drivers_manage.
CREATE OR REPLACE FUNCTION public.has_business_permission(bid uuid, perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT public.is_business_owner(bid) OR EXISTS (
    SELECT 1 FROM public.business_staff s JOIN public.users u ON u.id = s.user_id
    WHERE s.business_id = bid AND s.user_id = auth.uid() AND s.status = 'active'
      AND (s.permissions ->> perm) = 'true'
      AND coalesce(u.status, 'active') <> 'suspended' AND public.has_role(auth.uid(), 'business')
  )
$$;

-- A quien avisar de un tema del negocio: el dueno y los trabajadores que lo activaron (y tienen el permiso
-- que el tema supone). Temas: orders_new, orders_updates, drivers. Sin negocio (mandados) avisa al respaldo.
CREATE OR REPLACE FUNCTION public.business_notify_targets(p_business uuid, p_topic text, p_fallback uuid DEFAULT NULL)
  RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN p_business IS NULL THEN CASE WHEN p_fallback IS NULL THEN ARRAY[]::uuid[] ELSE ARRAY[p_fallback] END
    ELSE coalesce((
      SELECT array_agg(DISTINCT t.x) FROM (
        SELECT b."ownerId" AS x FROM public.businesses b WHERE b.id = p_business
        UNION
        SELECT s.user_id FROM public.business_staff s
        WHERE s.business_id = p_business AND s.status = 'active' AND (s.notify ->> p_topic) = 'true'
          AND CASE WHEN p_topic = 'drivers'
                   THEN (s.permissions ->> 'drivers_manage') = 'true' OR (s.permissions ->> 'orders_assign') = 'true'
                   ELSE (s.permissions ->> 'orders_view') = 'true' END
      ) t WHERE t.x IS NOT NULL
    ), ARRAY[]::uuid[])
  END
$$;
REVOKE ALL ON FUNCTION public.business_notify_targets(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- Registro de actividad: solo lo llaman funciones y triggers (nadie puede falsificarlo).
CREATE OR REPLACE FUNCTION public.log_business_activity(p_business uuid, p_action text, p_order uuid DEFAULT NULL, p_detail jsonb DEFAULT '{}'::jsonb)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  INSERT INTO public.business_activity (business_id, actor_id, actor_name, action, order_id, detail)
  SELECT p_business, u.id, u.name, p_action, p_order, coalesce(p_detail, '{}'::jsonb)
  FROM (SELECT 1) one LEFT JOIN public.users u ON u.id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.log_business_activity(uuid, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- ---------- 3. Politicas del equipo ----------
DROP POLICY IF EXISTS business_staff_select ON public.business_staff;
CREATE POLICY business_staff_select ON public.business_staff FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_business_owner(business_id) OR public.is_admin());
DROP POLICY IF EXISTS business_staff_delete ON public.business_staff;
CREATE POLICY business_staff_delete ON public.business_staff FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_business_owner(business_id));
DROP POLICY IF EXISTS business_activity_select ON public.business_activity;
CREATE POLICY business_activity_select ON public.business_activity FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id) OR public.is_admin());

-- Realtime: el trabajador ve al instante que le cambiaron los permisos.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'business_staff') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.business_staff;
  END IF;
END $$;

-- ---------- 4. Alta, aceptacion y permisos de trabajadores ----------
CREATE OR REPLACE FUNCTION public.generate_staff_code() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  new_code text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'business') THEN
    RAISE EXCEPTION 'Genera tu código desde la app de negocios';
  END IF;
  DELETE FROM public.staff_link_codes WHERE user_id = auth.uid() OR expires_at <= now();
  LOOP
    new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    BEGIN
      INSERT INTO public.staff_link_codes (code, user_id, expires_at) VALUES (new_code, auth.uid(), now() + interval '24 hours');
      RETURN new_code;
    EXCEPTION WHEN unique_violation THEN
      NULL;
    END;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.generate_staff_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_staff_code() TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_staff_by_code(p_business_id uuid, p_code text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  norm_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Fa-f]', '', 'g'));
  biz record;
  found_user uuid;
  link_id uuid;
  max_attempts constant integer := 5;
  window_len constant interval := interval '15 minutes';
BEGIN
  IF NOT public.is_business_owner(p_business_id) THEN
    RAISE EXCEPTION 'Solo el dueño puede agregar trabajadores';
  END IF;
  SELECT status, max_staff INTO biz FROM public.businesses WHERE id = p_business_id;
  IF biz.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar trabajadores cuando la plataforma lo apruebe';
  END IF;
  IF (SELECT count(*) FROM public.business_staff WHERE business_id = p_business_id) >= biz.max_staff THEN
    RAISE EXCEPTION 'Llegaste al límite de % trabajadores de tu negocio. Contacta a Coco para ampliarlo', biz.max_staff;
  END IF;

  DELETE FROM public.code_redeem_attempts WHERE attempted_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.code_redeem_attempts
      WHERE user_id = auth.uid() AND attempted_at > now() - window_len) >= max_attempts THEN
    RAISE EXCEPTION 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
  END IF;

  SELECT user_id INTO found_user FROM public.staff_link_codes WHERE code = norm_code AND expires_at > now() FOR UPDATE;
  IF found_user IS NULL THEN
    INSERT INTO public.code_redeem_attempts (user_id) VALUES (auth.uid());
    RETURN NULL;
  END IF;
  IF found_user = auth.uid() THEN
    RAISE EXCEPTION 'Ese código es tuyo: tú ya eres el dueño';
  END IF;
  IF EXISTS (SELECT 1 FROM public.business_staff WHERE business_id = p_business_id AND user_id = found_user) THEN
    RAISE EXCEPTION 'Esta persona ya es trabajador o tiene una invitación pendiente';
  END IF;

  INSERT INTO public.business_staff (business_id, user_id) VALUES (p_business_id, found_user) RETURNING id INTO link_id;
  DELETE FROM public.staff_link_codes WHERE code = norm_code;
  DELETE FROM public.code_redeem_attempts WHERE user_id = auth.uid();
  RETURN link_id;
END $$;
REVOKE ALL ON FUNCTION public.invite_staff_by_code(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_staff_by_code(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_staff_invitation(p_link_id uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link record;
BEGIN
  SELECT * INTO link FROM public.business_staff WHERE id = p_link_id AND user_id = auth.uid() AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitación no encontrada';
  END IF;
  IF p_accept THEN
    UPDATE public.business_staff SET status = 'active', accepted_at = now() WHERE id = p_link_id;
  ELSE
    DELETE FROM public.business_staff WHERE id = p_link_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.respond_staff_invitation(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_staff_invitation(uuid, boolean) TO authenticated;

-- Solo el dueno cambia permisos y avisos. Se normalizan las dependencias (quien cambia precios edita el
-- catalogo; quien edita el catalogo lo ve; cualquier accion de pedidos supone verlos).
CREATE OR REPLACE FUNCTION public.business_set_staff_access(p_link_id uuid, p_permissions jsonb, p_notify jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link record;
  perm_keys constant text[] := ARRAY['orders_view','orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage',
    'client_report','catalog_view','catalog_edit','prices_edit','business_toggle','hours_edit','sales_view','reviews_view','drivers_manage'];
  notify_keys constant text[] := ARRAY['orders_new','orders_updates','drivers'];
  perms jsonb := coalesce(p_permissions, '{}'::jsonb);
  notif jsonb := coalesce(p_notify, '{}'::jsonb);
  k text;
BEGIN
  SELECT * INTO link FROM public.business_staff WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(link.business_id) THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;
  IF jsonb_typeof(perms) <> 'object' OR jsonb_typeof(notif) <> 'object' THEN
    RAISE EXCEPTION 'Permisos no válidos';
  END IF;
  FOR k IN SELECT jsonb_object_keys(perms) LOOP
    IF NOT (k = ANY (perm_keys)) OR jsonb_typeof(perms -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Permiso no válido: %', k;
    END IF;
  END LOOP;
  FOR k IN SELECT jsonb_object_keys(notif) LOOP
    IF NOT (k = ANY (notify_keys)) OR jsonb_typeof(notif -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Aviso no válido: %', k;
    END IF;
  END LOOP;
  -- Solo se guardan los activos, ya normalizados.
  perms := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(perms) WHERE value = 'true'::jsonb);
  IF perms ?| ARRAY['orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage','client_report'] THEN
    perms := perms || '{"orders_view": true}'::jsonb;
  END IF;
  IF perms ? 'prices_edit' THEN perms := perms || '{"catalog_edit": true}'::jsonb; END IF;
  IF perms ? 'catalog_edit' THEN perms := perms || '{"catalog_view": true}'::jsonb; END IF;
  notif := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(notif) WHERE value = 'true'::jsonb);
  UPDATE public.business_staff SET permissions = perms, notify = notif WHERE id = p_link_id;
  PERFORM public.log_business_activity(link.business_id, 'staff_access_changed', NULL,
    jsonb_build_object('staff', (SELECT name FROM public.users WHERE id = link.user_id), 'permissions', perms));
END $$;
REVOKE ALL ON FUNCTION public.business_set_staff_access(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_set_staff_access(uuid, jsonb, jsonb) TO authenticated;

-- Avisos y registro de los vinculos (invitar, aceptar, quitar o salirse).
CREATE OR REPLACE FUNCTION public.business_staff_events() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  who text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = OLD.business_id;
    IF NOT FOUND THEN RETURN OLD; END IF;
    SELECT name INTO who FROM public.users WHERE id = OLD.user_id;
    IF auth.uid() = OLD.user_id THEN
      IF OLD.status = 'active' THEN
        PERFORM public.send_push(ARRAY[biz."ownerId"], 'Un trabajador salió del equipo', coalesce(who, 'Un trabajador') || ' dejó ' || biz.name || '.',
          jsonb_build_object('type', 'staff_left'));
      END IF;
    ELSIF auth.uid() IS NOT NULL THEN
      PERFORM public.send_push(ARRAY[OLD.user_id], CASE WHEN OLD.status = 'pending' THEN 'Invitación cancelada' ELSE 'Ya no formas parte del equipo' END,
        biz.name || CASE WHEN OLD.status = 'pending' THEN ' canceló su invitación.' ELSE ' te quitó del equipo.' END,
        jsonb_build_object('type', 'staff_removed'));
    END IF;
    IF OLD.status <> 'pending' OR auth.uid() <> OLD.user_id THEN
      PERFORM public.log_business_activity(OLD.business_id, CASE WHEN auth.uid() = OLD.user_id THEN 'staff_left' ELSE 'staff_removed' END, NULL,
        jsonb_build_object('staff', who));
    END IF;
    RETURN OLD;
  END IF;

  SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
  SELECT name INTO who FROM public.users WHERE id = NEW.user_id;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.send_push(ARRAY[NEW.user_id], 'Invitación de un negocio', biz.name || ' te invitó a trabajar en su equipo. Acepta desde tu perfil.',
      jsonb_build_object('type', 'staff_invitation'));
    PERFORM public.log_business_activity(NEW.business_id, 'staff_invited', NULL, jsonb_build_object('staff', who));
  ELSIF NEW.status = 'active' AND OLD.status = 'pending' THEN
    PERFORM public.send_push(ARRAY[biz."ownerId"], 'Nuevo trabajador', coalesce(who, 'Alguien') || ' aceptó unirse a ' || biz.name || '. Elige qué puede hacer.',
      jsonb_build_object('type', 'staff_joined'));
    PERFORM public.log_business_activity(NEW.business_id, 'staff_joined', NULL, jsonb_build_object('staff', who));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS business_staff_events ON public.business_staff;
CREATE TRIGGER business_staff_events AFTER INSERT OR UPDATE OF status OR DELETE ON public.business_staff
  FOR EACH ROW EXECUTE FUNCTION public.business_staff_events();

-- ---------- 5. Abrir/cerrar y horario (antes: escritura directa solo del dueno) ----------
CREATE OR REPLACE FUNCTION public.business_set_open(p_business_id uuid, p_open boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.has_business_permission(p_business_id, 'business_toggle') THEN
    RAISE EXCEPTION 'No tienes permiso para abrir o cerrar el negocio';
  END IF;
  UPDATE public.businesses SET "isOpen" = p_open, "updatedAt" = now() WHERE id = p_business_id;
  PERFORM public.log_business_activity(p_business_id, CASE WHEN p_open THEN 'business_opened' ELSE 'business_closed' END);
END $$;
REVOKE ALL ON FUNCTION public.business_set_open(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_set_open(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.business_set_hours(p_business_id uuid, p_opening_hours jsonb, p_auto_schedule boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.has_business_permission(p_business_id, 'hours_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para editar el horario';
  END IF;
  IF jsonb_typeof(p_opening_hours) <> 'array' OR jsonb_array_length(p_opening_hours) NOT BETWEEN 1 AND 7 THEN
    RAISE EXCEPTION 'Horario no válido';
  END IF;
  UPDATE public.businesses SET "openingHours" = p_opening_hours, "autoSchedule" = coalesce(p_auto_schedule, false), "updatedAt" = now()
  WHERE id = p_business_id;
  PERFORM public.log_business_activity(p_business_id, 'hours_changed');
END $$;
REVOKE ALL ON FUNCTION public.business_set_hours(uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_set_hours(uuid, jsonb, boolean) TO authenticated;

-- ---------- 6. Registro de actividad en pedidos, repartidores y precios ----------
CREATE OR REPLACE FUNCTION public.orders_log_activity() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.business_id IS NULL OR NOT public.is_business_member(NEW.business_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.log_business_activity(NEW.business_id, 'order_status', NEW.id,
      jsonb_build_object('from', OLD.status, 'to', NEW.status, 'reason', NEW.cancellation_reason));
  END IF;
  IF NEW.deposit_paid_at IS NOT NULL AND OLD.deposit_paid_at IS NULL THEN
    PERFORM public.log_business_activity(NEW.business_id, 'deposit_confirmed', NEW.id);
  END IF;
  IF NEW.deposit_refunded_at IS NOT NULL AND OLD.deposit_refunded_at IS NULL THEN
    PERFORM public.log_business_activity(NEW.business_id, 'refund_confirmed', NEW.id);
  END IF;
  IF coalesce(NEW.no_show, false) AND NOT coalesce(OLD.no_show, false) THEN
    PERFORM public.log_business_activity(NEW.business_id, 'no_show', NEW.id);
  END IF;
  IF NEW.proposed_for IS NOT NULL AND NEW.proposed_for IS DISTINCT FROM OLD.proposed_for THEN
    PERFORM public.log_business_activity(NEW.business_id, 'reschedule_proposed', NEW.id);
  END IF;
  IF NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for THEN
    PERFORM public.log_business_activity(NEW.business_id, 'rescheduled', NEW.id);
  END IF;
  IF NEW.pin_released_at IS NOT NULL AND OLD.pin_released_at IS NULL THEN
    PERFORM public.log_business_activity(NEW.business_id, 'pin_released', NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_log_activity ON public.orders;
CREATE TRIGGER orders_log_activity AFTER UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_log_activity();

CREATE OR REPLACE FUNCTION public.business_drivers_log_activity() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  bid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.business_id ELSE NEW.business_id END;
  did uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.driver_id ELSE NEW.driver_id END;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> did AND public.is_business_member(bid) THEN
    PERFORM public.log_business_activity(bid, CASE WHEN TG_OP = 'DELETE' THEN 'driver_removed' ELSE 'driver_invited' END, NULL,
      jsonb_build_object('driver', (SELECT name FROM public.users WHERE id = did)));
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS business_drivers_log_activity ON public.business_drivers;
CREATE TRIGGER business_drivers_log_activity AFTER INSERT OR DELETE ON public.business_drivers
  FOR EACH ROW EXECUTE FUNCTION public.business_drivers_log_activity();

-- Cambiar el precio de un producto o de una opcion exige el permiso de precios (crear uno nuevo con su
-- precio inicial solo exige editar el catalogo).
CREATE OR REPLACE FUNCTION public.products_guard_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.price IS DISTINCT FROM OLD.price AND auth.uid() IS NOT NULL THEN
    IF NOT public.has_business_permission(NEW.business_id, 'prices_edit') THEN
      RAISE EXCEPTION 'No tienes permiso para cambiar precios';
    END IF;
    PERFORM public.log_business_activity(NEW.business_id, 'price_changed', NULL,
      jsonb_build_object('product', NEW.name, 'from', OLD.price, 'to', NEW.price));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS products_guard_price ON public.products;
CREATE TRIGGER products_guard_price BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.products_guard_price();

CREATE OR REPLACE FUNCTION public.modifier_options_guard_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  bid uuid;
BEGIN
  IF NEW.extra_price IS DISTINCT FROM OLD.extra_price AND auth.uid() IS NOT NULL THEN
    SELECT business_id INTO bid FROM public.modifier_groups WHERE id = NEW.modifier_group_id;
    IF bid IS NOT NULL AND NOT public.has_business_permission(bid, 'prices_edit') THEN
      RAISE EXCEPTION 'No tienes permiso para cambiar precios';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS modifier_options_guard_price ON public.modifier_options;
CREATE TRIGGER modifier_options_guard_price BEFORE UPDATE ON public.modifier_options
  FOR EACH ROW EXECUTE FUNCTION public.modifier_options_guard_price();

-- ---------- 7. Politicas existentes: del dueno a "quien tenga el permiso" ----------
ALTER POLICY business_drivers_select ON public.business_drivers
  USING (driver_id = auth.uid() OR public.has_business_permission(business_id, 'drivers_manage') OR public.has_business_permission(business_id, 'orders_assign'));
ALTER POLICY business_drivers_delete ON public.business_drivers
  USING (driver_id = auth.uid() OR public.has_business_permission(business_id, 'drivers_manage'));
ALTER POLICY business_hours_write ON public.business_hours
  USING (public.has_business_permission(business_id, 'hours_edit')) WITH CHECK (public.has_business_permission(business_id, 'hours_edit'));
ALTER POLICY client_reports_select ON public.client_reports USING (public.has_business_permission(business_id, 'client_report'));
ALTER POLICY service_reports_select ON public.service_reports
  USING (client_id = auth.uid() OR public.has_business_permission(business_id, 'orders_view'));
ALTER POLICY order_reviews_select ON public.order_reviews
  USING (client_id = auth.uid() OR driver_id = auth.uid() OR public.has_business_permission(business_id, 'reviews_view'));
ALTER POLICY order_offers_select ON public.order_offers
  USING (driver_id = auth.uid() OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_offers.order_id AND public.has_business_permission(o.business_id, 'orders_view')));
ALTER POLICY order_incidents_select ON public.order_incidents
  USING (driver_id = auth.uid() OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_incidents.order_id AND public.has_business_permission(o.business_id, 'orders_view')));
ALTER POLICY driver_vehicles_select ON public.driver_vehicles
  USING (driver_id = auth.uid() OR EXISTS (SELECT 1 FROM public.orders o WHERE o.vehicle_id = driver_vehicles.id
         AND (o.client_id = auth.uid() OR public.has_business_permission(o.business_id, 'orders_view'))));

ALTER POLICY "Negocios pueden ver las ordenes que reciben" ON public.orders
  USING (public.has_business_permission(business_id, 'orders_view'));
ALTER POLICY "Negocios pueden actualizar el estado de la orden" ON public.orders
  USING (public.is_business_member(business_id)) WITH CHECK (public.is_business_member(business_id));

ALTER POLICY products_write ON public.products
  USING (public.has_business_permission(business_id, 'catalog_edit')) WITH CHECK (public.has_business_permission(business_id, 'catalog_edit'));
ALTER POLICY sections_write ON public.sections
  USING (public.has_business_permission(business_id, 'catalog_edit')) WITH CHECK (public.has_business_permission(business_id, 'catalog_edit'));
ALTER POLICY modifier_groups_write ON public.modifier_groups
  USING (public.has_business_permission(business_id, 'catalog_edit')) WITH CHECK (public.has_business_permission(business_id, 'catalog_edit'));
ALTER POLICY modifier_options_write ON public.modifier_options
  USING (EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = modifier_options.modifier_group_id AND public.has_business_permission(g.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = modifier_options.modifier_group_id AND public.has_business_permission(g.business_id, 'catalog_edit')));
ALTER POLICY product_modifiers_write ON public.product_modifiers
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_modifiers.product_id AND public.has_business_permission(p.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_modifiers.product_id AND public.has_business_permission(p.business_id, 'catalog_edit')));
ALTER POLICY product_sections_write ON public.product_sections
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_sections.product_id AND public.has_business_permission(p.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_sections.product_id AND public.has_business_permission(p.business_id, 'catalog_edit')));
ALTER POLICY cross_sell_groups_write ON public.product_cross_sell_groups
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_cross_sell_groups.origin_product_id AND public.has_business_permission(p.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_cross_sell_groups.origin_product_id AND public.has_business_permission(p.business_id, 'catalog_edit')));
ALTER POLICY cross_sell_items_write ON public.product_cross_sell_items
  USING (EXISTS (SELECT 1 FROM public.product_cross_sell_groups g JOIN public.products p ON p.id = g.origin_product_id
                 WHERE g.id = product_cross_sell_items.group_id AND public.has_business_permission(p.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.product_cross_sell_groups g JOIN public.products p ON p.id = g.origin_product_id
                 WHERE g.id = product_cross_sell_items.group_id AND public.has_business_permission(p.business_id, 'catalog_edit')));

-- El dueno ve el nombre y telefono de sus trabajadores y repartidores; un trabajador con permiso, los repartidores.
ALTER POLICY users_select_related ON public.users USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.client_id = users.id OR o.driver_id = users.id)
  OR EXISTS (SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = users.id
             AND (public.has_business_permission(bd.business_id, 'drivers_manage') OR public.has_business_permission(bd.business_id, 'orders_assign')))
  OR EXISTS (SELECT 1 FROM public.business_staff bs WHERE bs.user_id = users.id AND public.is_business_owner(bs.business_id))
);

-- ---------- 8. Funciones del negocio: permiso en lugar de dueno ----------

CREATE OR REPLACE FUNCTION public.business_complete_service(p_order_id uuid, p_final_amount numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

BEGIN

  SELECT id, business_id, status, fulfillment, total_is_estimate, scheduled_for INTO ord

  FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'orders_advance') THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN

    RAISE EXCEPTION 'Solo se cierra una cita confirmada';

  END IF;

  IF ord.scheduled_for > now() THEN

    RAISE EXCEPTION 'La cita aún no empieza: no se puede cerrar antes de su hora';

  END IF;

  IF ord.total_is_estimate AND (p_final_amount IS NULL OR p_final_amount < 0) THEN

    RAISE EXCEPTION 'Indica el monto final del servicio';

  END IF;



  PERFORM set_config('coco.service_action', 'on', true);

  UPDATE public.orders

  SET status = 'delivered', payment_status = 'paid', delivered_at = now(),

      subtotal = CASE WHEN total_is_estimate THEN p_final_amount ELSE subtotal END,

      total = CASE WHEN total_is_estimate THEN p_final_amount ELSE total END

  WHERE id = p_order_id;

  PERFORM set_config('coco.service_action', 'off', true);

END $function$;

CREATE OR REPLACE FUNCTION public.business_confirm_refund(p_order_id uuid, p_evidence_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, deposit_amount, deposit_refund INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'deposit_manage') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.deposit_refund IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Esta cita no tiene un reembolso pendiente';
  END IF;
  IF p_evidence_url IS NULL OR btrim(p_evidence_url) = '' OR char_length(p_evidence_url) > 500 THEN
    RAISE EXCEPTION 'Sube el comprobante de la transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET deposit_refund = 'refunded', deposit_refunded_at = now(), refund_evidence_url = btrim(p_evidence_url)
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Apartado reembolsado',
    'El negocio te devolvió $' || to_char(ord.deposit_amount, 'FM999999990.00') || '. Si no lo recibes, puedes reportarlo.',
    jsonb_build_object('type', 'refund_done', 'orderId', ord.id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.business_mark_no_show(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, status, fulfillment, scheduled_for INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'orders_advance') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se marca la inasistencia de una cita confirmada';
  END IF;
  IF ord.scheduled_for > now() THEN
    RAISE EXCEPTION 'La cita aún no ha llegado';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'business', no_show = true,
      cancellation_reason = 'El cliente no asistió a su cita'
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
END $function$;

CREATE OR REPLACE FUNCTION public.business_propose_reschedule(p_order_id uuid, p_at timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  expiry timestamptz;
BEGIN
  SELECT o.id, o.business_id, o.client_id, o.status, o.fulfillment, o.scheduled_for, o.duration_minutes,
         b.timezone, b.service_slot_minutes, coalesce(b."openingHours", '[]'::jsonb) AS hours
  INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'orders_respond') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status NOT IN ('pending', 'accepted') OR ord.scheduled_for <= now() THEN
    RAISE EXCEPTION 'Solo se propone otro horario en una cita pendiente o confirmada que aún no llega';
  END IF;
  IF p_at IS NULL OR p_at <= now() OR p_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'Elige una fecha futura (máximo 60 días)';
  END IF;
  IF p_at = ord.scheduled_for THEN
    RAISE EXCEPTION 'Elige un horario distinto al de la cita';
  END IF;
  IF jsonb_array_length(ord.hours) > 0 AND NOT (
       public.within_opening_hours(ord.hours, ord.timezone, p_at)
       AND public.within_opening_hours(ord.hours, ord.timezone, p_at + make_interval(mins => coalesce(ord.duration_minutes, ord.service_slot_minutes) - 1))
     ) THEN
    RAISE EXCEPTION 'Esa hora está fuera de tu horario de atención';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
  IF NOT public.service_slot_free(ord.business_id, p_at, p_order_id, ord.duration_minutes) THEN
    RAISE EXCEPTION 'Ese horario ya está ocupado';
  END IF;
  expiry := least(now() + make_interval(hours => public.platform_setting('service_proposal_hours')::int), ord.scheduled_for);
  IF expiry < now() + interval '10 minutes' THEN
    RAISE EXCEPTION 'La cita es muy pronto para proponer otro horario: cancélala o confírmala';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET proposed_for = p_at, proposal_expires_at = expiry,
      proposal_note = nullif(left(btrim(coalesce(p_note, '')), 200), '')
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'El negocio propone otro horario',
    'Nuevo horario: ' || to_char(p_at AT TIME ZONE ord.timezone, 'DD/MM HH24:MI') || '. Respóndelo antes de '
      || to_char(expiry AT TIME ZONE ord.timezone, 'DD/MM HH24:MI') || ' o la cita se cancela.',
    jsonb_build_object('type', 'reschedule_proposed', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.business_reschedule_service(p_order_id uuid, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT o.id, o.business_id, o.client_id, o.status, o.fulfillment, o.duration_minutes, b.timezone, b.service_slot_minutes,
         coalesce(b."openingHours", '[]'::jsonb) AS hours
  INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'orders_respond') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se reprograma una cita confirmada';
  END IF;
  IF p_at IS NULL OR p_at <= now() OR p_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'Elige una fecha futura (máximo 60 días)';
  END IF;
  IF jsonb_array_length(ord.hours) > 0 AND NOT (
       public.within_opening_hours(ord.hours, ord.timezone, p_at)
       AND public.within_opening_hours(ord.hours, ord.timezone, p_at + make_interval(mins => coalesce(ord.duration_minutes, ord.service_slot_minutes) - 1))
     ) THEN
    RAISE EXCEPTION 'Esa hora está fuera de tu horario de atención';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
  IF NOT public.service_slot_free(ord.business_id, p_at, p_order_id, ord.duration_minutes) THEN
    RAISE EXCEPTION 'Ese horario ya está ocupado';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET scheduled_for = p_at, proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Tu cita cambió de fecha',
    'Nueva fecha: ' || to_char(p_at AT TIME ZONE ord.timezone, 'DD/MM HH24:MI'),
    jsonb_build_object('type', 'order_rescheduled', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.business_release_delivery_pin(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

BEGIN

  SELECT id, business_id, client_id, driver_id, status, fulfillment, pin_required, pin_released_at INTO ord

  FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR ord.business_id IS NULL OR NOT public.has_business_permission(ord.business_id, 'orders_advance') THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF ord.fulfillment <> 'delivery' OR ord.driver_id IS NULL OR ord.status NOT IN ('assigned', 'in_transit') THEN

    RAISE EXCEPTION 'Solo se libera el PIN de un pedido a domicilio con repartidor';

  END IF;

  IF NOT ord.pin_required OR ord.pin_released_at IS NOT NULL THEN

    RAISE EXCEPTION 'Este pedido ya no requiere PIN';

  END IF;



  PERFORM set_config('coco.pin_action', 'on', true);

  UPDATE public.orders SET pin_released_at = now() WHERE id = p_order_id;

  PERFORM set_config('coco.pin_action', 'off', true);

  UPDATE public.order_pins SET attempts = 0, locked_until = NULL WHERE order_id = p_order_id;



  PERFORM public.send_push(ARRAY[ord.driver_id], 'PIN liberado',

    'El negocio liberó el PIN: ya puedes confirmar la entrega.',

    jsonb_build_object('type', 'pin_released', 'orderId', p_order_id));

  PERFORM public.send_push(ARRAY[ord.client_id], 'Entrega sin PIN',

    'El negocio liberó el código de entrega de tu pedido.',

    jsonb_build_object('type', 'pin_released', 'orderId', p_order_id));

END $function$;

CREATE OR REPLACE FUNCTION public.business_report_client(p_order_id uuid, p_reason text, p_evidence_urls text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

  rid uuid;

  url text;

BEGIN

  SELECT id, business_id, client_id, fulfillment, status, no_show, deposit_amount INTO ord

  FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'client_report') THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF ord.fulfillment <> 'service' OR NOT ord.no_show THEN

    RAISE EXCEPTION 'Solo se reporta a un cliente que no asistió a su cita';

  END IF;

  IF ord.deposit_amount > 0 THEN

    RAISE EXCEPTION 'Esta cita tenía apartado: ya lo conservas. Los reportes son para citas sin apartado';

  END IF;

  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN

    RAISE EXCEPTION 'Cuenta qué pasó (mínimo 10 caracteres)';

  END IF;

  IF p_evidence_urls IS NULL OR cardinality(p_evidence_urls) NOT BETWEEN 1 AND 5 THEN

    RAISE EXCEPTION 'Adjunta de 1 a 5 capturas como evidencia';

  END IF;

  -- Las evidencias deben estar en la carpeta del propio negocio.

  FOREACH url IN ARRAY p_evidence_urls LOOP

    IF url NOT LIKE '%/merchants/' || ord.business_id::text || '/%' THEN

      RAISE EXCEPTION 'Evidencia no válida';

    END IF;

  END LOOP;

  IF EXISTS (SELECT 1 FROM public.client_reports WHERE order_id = p_order_id) THEN

    RAISE EXCEPTION 'Ya reportaste esta cita';

  END IF;

  INSERT INTO public.client_reports (order_id, business_id, client_id, reason, evidence_urls)

  VALUES (p_order_id, ord.business_id, ord.client_id, left(btrim(p_reason), 500), p_evidence_urls)

  RETURNING id INTO rid;

  RETURN rid;

END $function$;

CREATE OR REPLACE FUNCTION public.business_set_deposit_paid(p_order_id uuid, p_paid boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, status, fulfillment, deposit_amount INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'deposit_manage') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por confirmar';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END,
      deposit_reported_at = CASE WHEN p_paid THEN deposit_reported_at ELSE NULL END
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);

  IF p_paid THEN
    PERFORM public.send_push(
      ARRAY[ord.client_id],
      'Apartado recibido',
      'El negocio confirmó tu apartado de $' || to_char(ord.deposit_amount, 'FM999990.00'),
      jsonb_build_object('type', 'deposit_received', 'orderId', p_order_id)
    );
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.duplicate_modifier_group(p_group_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  src public.modifier_groups;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.modifier_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grupo no encontrado';
  END IF;
  IF NOT public.has_business_permission(src.business_id, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;

  INSERT INTO public.modifier_groups (business_id, name, internal_name, min_selectable, max_selectable, is_available)
  VALUES (src.business_id, src.name || ' (copia)', src.internal_name, src.min_selectable, src.max_selectable, src.is_available)
  RETURNING id INTO new_id;

  INSERT INTO public.modifier_options (modifier_group_id, name, extra_price, is_available)
  SELECT new_id, name, extra_price, is_available FROM public.modifier_options WHERE modifier_group_id = p_group_id;
  RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.duplicate_product(p_product_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  src public.products;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.has_business_permission(src.business_id, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;

  INSERT INTO public.products (
    business_id, name, description, price, image_url, is_available, position,
    max_per_order, tags, compare_at_price, calories
  )
  SELECT src.business_id, src.name || ' (copia)', src.description, src.price, src.image_url,
         src.is_available, coalesce(max(p.position), 0) + 1,
         src.max_per_order, src.tags, src.compare_at_price, src.calories
  FROM public.products p WHERE p.business_id = src.business_id
  RETURNING id INTO new_id;

  INSERT INTO public.product_sections (product_id, section_id)
  SELECT new_id, section_id FROM public.product_sections WHERE product_id = p_product_id;
  INSERT INTO public.product_modifiers (product_id, modifier_group_id)
  SELECT new_id, modifier_group_id FROM public.product_modifiers WHERE product_id = p_product_id;
  RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.invite_driver_by_code(p_business_id uuid, p_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  norm_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Fa-f]', '', 'g'));

  found_driver uuid;

  link_id uuid;

  max_attempts constant integer := 5;

  window_len constant interval := interval '15 minutes';

BEGIN

  IF NOT public.has_business_permission(p_business_id, 'drivers_manage') THEN

    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';

  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND status = 'active') THEN

    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar repartidores cuando la plataforma lo apruebe';

  END IF;



  DELETE FROM public.code_redeem_attempts WHERE attempted_at < now() - interval '1 day';

  IF (SELECT count(*) FROM public.code_redeem_attempts

      WHERE user_id = auth.uid() AND attempted_at > now() - window_len) >= max_attempts THEN

    RAISE EXCEPTION 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';

  END IF;



  SELECT driver_id INTO found_driver

  FROM public.driver_link_codes

  WHERE code = norm_code AND expires_at > now()

  FOR UPDATE;



  IF found_driver IS NULL THEN

    INSERT INTO public.code_redeem_attempts (user_id) VALUES (auth.uid());

    RETURN NULL;

  END IF;



  IF EXISTS (

    SELECT 1 FROM public.business_drivers

    WHERE business_id = p_business_id AND driver_id = found_driver

  ) THEN

    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';

  END IF;



  INSERT INTO public.business_drivers (business_id, driver_id)

  VALUES (p_business_id, found_driver)

  RETURNING id INTO link_id;



  DELETE FROM public.driver_link_codes WHERE code = norm_code;

  DELETE FROM public.code_redeem_attempts WHERE user_id = auth.uid();

  RETURN link_id;

END $function$;

CREATE OR REPLACE FUNCTION public.invite_existing_driver(p_business_id uuid, p_driver_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  link_id uuid;

BEGIN

  IF NOT public.has_business_permission(p_business_id, 'drivers_manage') THEN

    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';

  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND status = 'active') THEN

    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar repartidores cuando la plataforma lo apruebe';

  END IF;



  IF NOT EXISTS (

    SELECT 1 FROM public.business_drivers bd

    WHERE bd.driver_id = p_driver_id

      AND bd.business_id <> p_business_id

      AND bd.status = 'active'

      AND public.has_business_permission(bd.business_id, 'drivers_manage')

  ) THEN

    RAISE EXCEPTION 'Ese repartidor no pertenece a ninguno de tus otros negocios';

  END IF;



  IF EXISTS (

    SELECT 1 FROM public.business_drivers

    WHERE business_id = p_business_id AND driver_id = p_driver_id

  ) THEN

    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';

  END IF;



  INSERT INTO public.business_drivers (business_id, driver_id)

  VALUES (p_business_id, p_driver_id)

  RETURNING id INTO link_id;

  RETURN link_id;

END $function$;

CREATE OR REPLACE FUNCTION public.offer_order_to_independents(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

  total integer;

BEGIN

  SELECT business_id, status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN

    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';

  END IF;

  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN

    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';

  END IF;



  PERFORM public.offer_to_independents(p_order_id);

  SELECT count(*) INTO total FROM public.order_offers

  WHERE order_id = p_order_id AND expires_at > now();

  IF total = 0 THEN

    RAISE EXCEPTION 'No hay repartidores independientes disponibles';

  END IF;

  RETURN total;

END $function$;

CREATE OR REPLACE FUNCTION public.set_product_sold_out(p_product_id uuid, p_sold_out boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz uuid;
  tz text;
BEGIN
  SELECT p.business_id, b.timezone INTO biz, tz
  FROM public.products p JOIN public.businesses b ON b.id = p.business_id
  WHERE p.id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.has_business_permission(biz, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  UPDATE public.products
  SET sold_out_until = CASE WHEN p_sold_out
        THEN (date_trunc('day', now() AT TIME ZONE tz) + interval '1 day') AT TIME ZONE tz
        ELSE NULL END
  WHERE id = p_product_id;
END $function$;

CREATE OR REPLACE FUNCTION public.update_business_driver(p_link_id uuid, p_paused boolean, p_schedule jsonb, p_max_active_orders integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  biz uuid;

BEGIN

  SELECT business_id INTO biz FROM public.business_drivers WHERE id = p_link_id;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Repartidor no encontrado';

  END IF;

  IF NOT public.has_business_permission(biz, 'drivers_manage') THEN

    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';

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

END $function$;

CREATE OR REPLACE FUNCTION public.can_read_business(p_business uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business AND b."ownerId" = auth.uid())
    OR EXISTS (SELECT 1 FROM public.business_staff s WHERE s.business_id = p_business AND s.user_id = auth.uid())
    OR public.is_admin()
    OR EXISTS (SELECT 1 FROM public.orders o
               WHERE o.business_id = p_business AND (o.client_id = auth.uid() OR o.driver_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.business_drivers bd
               WHERE bd.business_id = p_business AND bd.driver_id = auth.uid())
  )
$function$;

CREATE OR REPLACE FUNCTION public.can_write_media(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND split_part(p_name, '/', 1) IN ('customers', 'drivers', 'merchants')
     AND (
          split_part(p_name, '/', 2) = auth.uid()::text
       OR EXISTS (SELECT 1 FROM public.businesses b
                  WHERE b.id::text = split_part(p_name, '/', 2) AND b."ownerId" = auth.uid())
       OR (split_part(p_name, '/', 1) = 'merchants' AND EXISTS (SELECT 1 FROM public.businesses b
           WHERE b.id::text = split_part(p_name, '/', 2) AND public.is_business_member(b.id)))
       OR public.is_admin()
     )
$function$;

CREATE OR REPLACE FUNCTION public.businesses_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending_approval';
      NEW.plan := 'free';
      NEW."weeklyDebt" := 0;
      NEW."platformFee" := 0;
      NEW.rating := 0;
      NEW."totalOrders" := 0;
      NEW."deactivatedFrom" := NULL;
      NEW.free_shipping_sponsor := 'business';
      NEW.max_staff := 100;
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW."platformFee" IS DISTINCT FROM OLD."platformFee"
       OR NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt"
       OR NEW."lastPaymentDate" IS DISTINCT FROM OLD."lastPaymentDate"
       OR NEW."paymentDeadline" IS DISTINCT FROM OLD."paymentDeadline"
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW."totalOrders" IS DISTINCT FROM OLD."totalOrders"
       OR NEW."deactivatedFrom" IS DISTINCT FROM OLD."deactivatedFrom"
       OR NEW.free_shipping_sponsor IS DISTINCT FROM OLD.free_shipping_sponsor
       OR NEW.max_staff IS DISTINCT FROM OLD.max_staff
       OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
      RAISE EXCEPTION 'No puedes modificar ese dato del negocio';
    END IF;
  END IF;

  -- Pendiente de aprobación, suspendido o desactivado: no puede estar abierto.
  IF NEW.status IS DISTINCT FROM 'active' THEN
    NEW."isOpen" := false;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;
  -- Las funciones de mandados (contraofertas, cancelar, cobrar el adelanto) activan esta marca.
  IF OLD.kind = 'errand' AND current_setting('coco.errand_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- La reprogramacion de una cita la hace business_reschedule_service.
  IF current_setting('coco.service_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- order_items_resync_total recalcula subtotal, envio y total al agregar los articulos del pedido.
  IF current_setting('coco.order_items_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- business_release_delivery_pin libera el PIN de un pedido: es lo unico que cambia.
  IF current_setting('coco.pin_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.deposit_refund IS DISTINCT FROM OLD.deposit_refund
     OR NEW.deposit_refund_due_at IS DISTINCT FROM OLD.deposit_refund_due_at
     OR NEW.deposit_refunded_at IS DISTINCT FROM OLD.deposit_refunded_at
     OR NEW.refund_evidence_url IS DISTINCT FROM OLD.refund_evidence_url
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.errand_type IS DISTINCT FROM OLD.errand_type
     OR NEW.errand_description IS DISTINCT FROM OLD.errand_description
     OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
     OR NEW.pickup_location IS DISTINCT FROM OLD.pickup_location
     OR NEW.errand_payment IS DISTINCT FROM OLD.errand_payment
     OR NEW.advance_collected_at IS DISTINCT FROM OLD.advance_collected_at
     OR NEW.min_vehicle IS DISTINCT FROM OLD.min_vehicle
     OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
     OR NEW.fulfillment IS DISTINCT FROM OLD.fulfillment
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for
     OR NEW.service_place IS DISTINCT FROM OLD.service_place
     OR NEW.deposit_amount IS DISTINCT FROM OLD.deposit_amount
     OR NEW.deposit_paid_at IS DISTINCT FROM OLD.deposit_paid_at
     OR NEW.no_show IS DISTINCT FROM OLD.no_show
     OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
     OR NEW.deposit_due_at IS DISTINCT FROM OLD.deposit_due_at
     OR NEW.total_is_estimate IS DISTINCT FROM OLD.total_is_estimate
     OR NEW.pin_required IS DISTINCT FROM OLD.pin_required
     OR NEW.pin_released_at IS DISTINCT FROM OLD.pin_released_at
     OR NEW.proposed_for IS DISTINCT FROM OLD.proposed_for
     OR NEW.proposal_note IS DISTINCT FROM OLD.proposal_note
     OR NEW.proposal_expires_at IS DISTINCT FROM OLD.proposal_expires_at
     OR NEW.deposit_reported_at IS DISTINCT FROM OLD.deposit_reported_at THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente, los montos ni el vencimiento del pedido';
  END IF;
  IF NEW.cancelled_by = 'system' AND OLD.cancelled_by IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'La cancelacion automatica solo la realiza el sistema';
  END IF;
  -- Un dueño que ademas es el repartidor asignado (repartidor propio de su negocio) avanza el
  -- pedido como repartidor: en camino y entregado. Cancelar o liberar el pedido sigue siendo del dueño.
  owns := public.is_business_member(OLD.business_id)
    AND NOT (OLD.driver_id = uid
             AND ((OLD.status = 'assigned' AND NEW.status = 'in_transit')
               OR (OLD.status = 'in_transit' AND NEW.status = 'delivered')));
  IF owns THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'El negocio no puede cambiar el estado de pago';
    END IF;
    IF NEW.status = OLD.status THEN
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        RAISE EXCEPTION 'El repartidor solo se cambia al asignar o liberar el pedido';
      END IF;
    ELSIF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_respond') THEN
        RAISE EXCEPTION 'No tienes permiso para aceptar pedidos';
      END IF;
      IF OLD.proposed_for IS NOT NULL THEN
        RAISE EXCEPTION 'Espera la respuesta del cliente al nuevo horario que propusiste';
      END IF;
      IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= now() THEN
        RAISE EXCEPTION 'El pedido expiro: ya no se puede aceptar';
      END IF;
      IF OLD.fulfillment = 'service' AND OLD.scheduled_for <= now() THEN
        RAISE EXCEPTION 'La fecha de la cita ya pasó';
      END IF;
      -- Un negocio cerrado no acepta pedidos pendientes: debe abrir primero. Las citas no dependen de
      -- que el negocio este abierto ahora (se agendan para dias posteriores).
      IF OLD.fulfillment <> 'service'
         AND NOT coalesce((SELECT b."isOpen" FROM public.businesses b WHERE b.id = OLD.business_id), true) THEN
        RAISE EXCEPTION 'Abre tu negocio para aceptar pedidos';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_assign') THEN
        RAISE EXCEPTION 'No tienes permiso para asignar repartidores';
      END IF;
      -- El dueño puede quedarse el pedido el mismo (NEW.driver_id = uid) sin estar vinculado como repartidor.
      IF OLD.fulfillment <> 'delivery' OR NEW.driver_id IS NULL OR (
        (NEW.driver_id IS DISTINCT FROM uid OR NOT public.is_business_owner(OLD.business_id)) AND NOT EXISTS (
          SELECT 1 FROM public.business_drivers bd
          WHERE bd.business_id = OLD.business_id
            AND bd.driver_id = NEW.driver_id
            AND bd.status = 'active'
            AND NOT bd.paused
        )
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio o está en pausa';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' AND OLD.fulfillment = 'pickup' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_advance') THEN
        RAISE EXCEPTION 'No tienes permiso para cerrar pedidos';
      END IF;
      -- Recogida en tienda: la cierra el dueno y se cobra en el momento (una cita se cierra con business_complete_service).
      NEW.payment_status := 'paid';
    ELSIF OLD.status = 'assigned' AND NEW.status = 'accepted' THEN
      IF NOT public.has_business_permission(OLD.business_id, 'orders_assign') THEN
        RAISE EXCEPTION 'No tienes permiso para liberar pedidos';
      END IF;
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSIF OLD.status IN ('pending','accepted','assigned') AND NEW.status = 'cancelled' THEN
      IF NOT (public.has_business_permission(OLD.business_id, 'orders_cancel')
              OR (OLD.status = 'pending' AND public.has_business_permission(OLD.business_id, 'orders_respond'))) THEN
        RAISE EXCEPTION 'No tienes permiso para cancelar pedidos';
      END IF;
      IF NEW.cancellation_reason IS NULL OR btrim(NEW.cancellation_reason) = '' THEN
        RAISE EXCEPTION 'Indica el motivo de la cancelacion';
      END IF;
      NEW.cancelled_by := 'business';
    ELSE
      RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;
  -- Repartidor del pedido. Asignar o cambiar de repartidor no pasa por aqui: lo hacen el dueno
  -- o accept_independent_order, donde OLD.driver_id aun no es el usuario.
  IF NOT owns AND OLD.driver_id = uid THEN
    IF OLD.status = 'assigned' AND NEW.status = 'accepted'
       AND current_setting('coco.driver_release', true) = 'on' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSE
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
         OR NEW.driver_type IS DISTINCT FROM OLD.driver_type
         OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
         OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason THEN
        RAISE EXCEPTION 'El repartidor solo puede avanzar el estado de su pedido';
      END IF;
      IF NEW.status = OLD.status THEN
        IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
          RAISE EXCEPTION 'El pago se registra al confirmar la entrega';
        END IF;
      ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
        -- Mandado "paso por el dinero": no sale sin haber recogido el adelanto del cliente.
        IF OLD.kind = 'errand' AND OLD.errand_payment = 'driver_picks_up' AND OLD.subtotal > 0
           AND OLD.advance_collected_at IS NULL THEN
          RAISE EXCEPTION 'Primero recoge el dinero con el cliente';
        END IF;
      ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
        IF current_setting('coco.delivery_confirm', true) IS DISTINCT FROM 'on' THEN
          RAISE EXCEPTION 'La entrega se confirma con confirm_delivery';
        END IF;
        NEW.payment_status := 'paid'; -- cobro en efectivo al entregar
      ELSE
        RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
      END IF;
    END IF;
  END IF;
  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$;

-- ---------- 9. Avisos (push) al negocio: dueno + trabajadores con el aviso activo ----------

CREATE OR REPLACE FUNCTION public.orders_push_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  owner_id uuid;
  tz text;
BEGIN
  -- Mandado: no hay negocio. Solo se avisa al cliente si nadie lo tomo a tiempo.
  IF NEW.kind = 'errand' THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled'
       AND NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Mandado sin repartidor',
        'Ningún repartidor tomó tu mandado a tiempo. Puedes volver a pedirlo.',
        jsonb_build_object('type', 'errand_expired', 'orderId', NEW.id)
      );
    END IF;
    RETURN NEW;
  END IF;

  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_new'),
        CASE NEW.fulfillment WHEN 'service' THEN 'Nueva solicitud de cita' WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
        coalesce(NEW.client_name, 'Un cliente') || CASE WHEN NEW.scheduled_for IS NOT NULL THEN ' · ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI') ELSE '' END || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  ELSIF NEW.status = 'accepted' AND OLD.status = 'pending' AND NEW.fulfillment <> 'delivery' THEN
    PERFORM public.send_push(
      ARRAY[NEW.client_id],
      CASE NEW.fulfillment WHEN 'service' THEN 'Cita confirmada' ELSE 'Pedido confirmado' END,
      CASE WHEN NEW.scheduled_for IS NOT NULL
        THEN 'Te esperan el ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI')
        ELSE 'El negocio está preparando tu pedido' END,
      jsonb_build_object('type', 'order_confirmed', 'orderId', NEW.id)
    );
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF NEW.cancelled_by = 'business' AND NEW.fulfillment <> 'delivery' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE NEW.fulfillment WHEN 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El negocio canceló tu pedido'),
        jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' AND NEW.fulfillment = 'service' AND NEW.deposit_amount > 0
          AND NEW.deposit_paid_at IS NULL THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Cita liberada',
        'No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Cita liberada por falta de apartado',
        coalesce(NEW.client_name, 'El cliente') || ' no pagó su apartado y el horario quedó libre',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.remind_expiring_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT o.id, o.expires_at, o.business_id, b."ownerId" AS owner_id
    FROM public.orders o
    JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'pending'
      AND o.expires_at > now()
      AND o.expires_at - now() <= public.order_reminder_lead()
      AND NOT EXISTS (SELECT 1 FROM public.order_push_reminders p WHERE p.order_id = o.id)
  LOOP
    INSERT INTO public.order_push_reminders (order_id) VALUES (r.id) ON CONFLICT DO NOTHING;
    PERFORM public.send_push(
      public.business_notify_targets(r.business_id, 'orders_new'),
      'Pedido por vencer',
      'Quedan ' || greatest(1, ceil(extract(epoch FROM (r.expires_at - now())) / 60)::int)
        || ' min para aceptarlo',
      jsonb_build_object('type', 'order_reminder', 'orderId', r.id)
    );
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.client_report_deposit(p_order_id uuid, p_proof_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

  owner_id uuid;

BEGIN

  SELECT id, client_id, business_id, status, fulfillment, deposit_amount, deposit_paid_at, deposit_reported_at, client_name

  INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN

    RAISE EXCEPTION 'Esta cita no tiene un apartado por pagar';

  END IF;

  IF ord.deposit_paid_at IS NOT NULL OR ord.deposit_reported_at IS NOT NULL THEN

    RETURN;

  END IF;

  -- El comprobante debe ser una imagen subida a la carpeta del propio cliente.

  IF p_proof_url IS NULL OR p_proof_url NOT LIKE '%/customers/' || auth.uid()::text || '/%' THEN

    RAISE EXCEPTION 'Sube la foto de tu comprobante de transferencia';

  END IF;

  PERFORM set_config('coco.service_action', 'on', true);

  UPDATE public.orders SET deposit_reported_at = now(), deposit_proof_url = p_proof_url WHERE id = p_order_id;

  PERFORM set_config('coco.service_action', 'off', true);

  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = ord.business_id;

  PERFORM public.send_push(

    public.business_notify_targets(ord.business_id, 'orders_updates'),

    'El cliente dice que ya depositó',

    coalesce(ord.client_name, 'Tu cliente') || ' transfirió $' || to_char(ord.deposit_amount, 'FM999999990.00') || ' y subió su comprobante. Revisa tu cuenta y confirma el apartado.',

    jsonb_build_object('type', 'deposit_reported', 'orderId', p_order_id)

  );

END $function$;

CREATE OR REPLACE FUNCTION public.client_report_service(p_order_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  owner_id uuid;
  rid uuid;
BEGIN
  SELECT id, client_id, business_id, fulfillment, status, deposit_refund, deposit_refund_due_at, client_name INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'cancelled' OR ord.deposit_refund NOT IN ('pending', 'refunded') THEN
    RAISE EXCEPTION 'Esta cita no tiene un reembolso que reportar';
  END IF;
  IF ord.deposit_refund = 'pending' AND ord.deposit_refund_due_at > now() THEN
    RAISE EXCEPTION 'El negocio aún tiene tiempo para devolver tu apartado';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'Cuéntanos qué pasó (mínimo 10 caracteres)';
  END IF;
  IF EXISTS (SELECT 1 FROM public.service_reports WHERE order_id = p_order_id AND status = 'open') THEN
    RAISE EXCEPTION 'Ya tienes un reporte abierto de esta cita';
  END IF;
  INSERT INTO public.service_reports (order_id, client_id, business_id, reason)
  VALUES (p_order_id, ord.client_id, ord.business_id, left(btrim(p_reason), 500))
  RETURNING id INTO rid;
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = ord.business_id;
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'orders_updates'),
    'Reporte de un cliente',
    coalesce(ord.client_name, 'Un cliente') || ' reportó que no recibió la devolución de su apartado. Atiéndelo para evitar sanciones.',
    jsonb_build_object('type', 'service_report', 'orderId', ord.id)
  );
  RETURN rid;
END $function$;

CREATE OR REPLACE FUNCTION public.client_respond_reschedule(p_order_id uuid, p_accept boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  owner_id uuid;
  tz text;
  res text;
BEGIN
  SELECT o.id, o.client_id, o.business_id, o.status, o.fulfillment, o.proposed_for, o.proposal_expires_at, o.duration_minutes
  INTO ord FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status NOT IN ('pending', 'accepted') OR ord.proposed_for IS NULL THEN
    RAISE EXCEPTION 'Esta cita no tiene un horario por responder';
  END IF;
  IF ord.proposal_expires_at <= now() THEN
    RAISE EXCEPTION 'La propuesta ya venció';
  END IF;
  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = ord.business_id;

  PERFORM set_config('coco.service_action', 'on', true);
  IF p_accept THEN
    PERFORM pg_advisory_xact_lock(hashtext(ord.business_id::text));
    IF NOT public.service_slot_free(ord.business_id, ord.proposed_for, p_order_id, ord.duration_minutes) THEN
      PERFORM set_config('coco.service_action', 'off', true);
      RAISE EXCEPTION 'Ese horario ya no está disponible: pide al negocio que te proponga otro';
    END IF;
    UPDATE public.orders
    SET scheduled_for = proposed_for, proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
    WHERE id = p_order_id;
    PERFORM public.send_push(public.business_notify_targets(ord.business_id, 'orders_updates'), 'El cliente aceptó el nuevo horario',
      'La cita quedó para el ' || to_char((SELECT scheduled_for FROM public.orders WHERE id = p_order_id) AT TIME ZONE tz, 'DD/MM HH24:MI') || '.',
      jsonb_build_object('type', 'reschedule_accepted', 'orderId', p_order_id));
    res := 'accepted';
  ELSE
    UPDATE public.orders
    SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'El cliente no aceptó el nuevo horario',
        proposed_for = NULL, proposal_note = NULL, proposal_expires_at = NULL
    WHERE id = p_order_id;
    SELECT coalesce(deposit_refund, 'none') INTO res FROM public.orders WHERE id = p_order_id;
  END IF;
  PERFORM set_config('coco.service_action', 'off', true);
  RETURN res;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_service_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  fee numeric := 0;
  refund text;
  owner_id uuid;
BEGIN
  IF OLD.platform_fee > 0 THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'delivered' OR (NEW.status = 'cancelled' AND NEW.no_show) THEN
    IF NEW.deposit_paid_at IS NOT NULL THEN
      fee := public.service_commission(NEW.deposit_amount);
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'client' THEN
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      IF public.service_deposit_refundable(NEW.business_id, NEW.scheduled_for) THEN
        refund := 'pending';
      ELSIF NEW.deposit_paid_at IS NOT NULL THEN
        -- Cancelo tarde: el negocio conserva el apartado y la plataforma su comision.
        refund := 'forfeited';
        fee := public.service_commission(NEW.deposit_amount);
      END IF;
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'system' THEN
    -- La cita se cayo sin culpa del cliente (propuesta sin respuesta o rechazada, negocio sin responder):
    -- si ya deposito, el negocio devuelve el apartado completo y no hay comision.
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      refund := 'pending';
    END IF;
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'business' THEN
    IF NEW.deposit_paid_at IS NOT NULL OR NEW.deposit_reported_at IS NOT NULL THEN
      refund := 'pending';
    END IF;
    IF NEW.accepted_at IS NOT NULL
       AND now() > NEW.accepted_at + make_interval(mins => public.platform_setting('service_cancel_grace_minutes')::int) THEN
      fee := round(public.service_commission(NEW.deposit_amount) * least(public.platform_setting('service_cancel_fee_percent'), 100) / 100, 2);
    END IF;
  END IF;

  IF refund IS NOT NULL THEN
    NEW.deposit_refund := refund;
    IF refund = 'pending' THEN
      NEW.deposit_refund_due_at := now() + make_interval(hours => public.platform_setting('service_refund_report_hours')::int);
      SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = NEW.business_id;
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Devuelve un apartado',
        'Transfiere $' || to_char(NEW.deposit_amount, 'FM999999990.00') || ' a ' || coalesce(NEW.client_name, 'tu cliente')
          || ' y sube el comprobante antes de ' || to_char(NEW.deposit_refund_due_at AT TIME ZONE
            (SELECT timezone FROM public.businesses WHERE id = NEW.business_id), 'DD/MM HH24:MI') || '.',
        jsonb_build_object('type', 'refund_pending', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  IF fee > 0 THEN
    NEW.platform_fee := fee;
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + fee WHERE id = NEW.business_id;
    PERFORM set_config('coco.business_admin', 'off', true);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.driver_release_order(p_order_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT o.business_id, o.status, o.driver_id, o.advance_collected_at, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ya recogiste el dinero del cliente: repórtalo como problema para resolverlo';
  END IF;
  IF ord.status <> 'assigned' THEN
    RAISE EXCEPTION 'Solo puedes soltar un pedido que aún no recoges';
  END IF;

  PERFORM set_config('coco.driver_release', 'on', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = p_order_id;

  SELECT coalesce(name, 'El repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'drivers', ord.owner_id),
    'Pedido liberado',
    driver_name || ' soltó el pedido: ' || left(btrim(p_reason), 120),
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.driver_report_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  label text;
BEGIN
  SELECT o.business_id, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo puedes reportar un problema de un pedido tuyo en curso';
  END IF;

  INSERT INTO public.order_incidents (order_id, driver_id, kind, note)
  VALUES (p_order_id, auth.uid(), p_kind, nullif(btrim(coalesce(p_note, '')), ''));

  label := CASE p_kind
    WHEN 'client_unreachable' THEN 'El cliente no contesta'
    WHEN 'wrong_address' THEN 'La dirección no existe o es incorrecta'
    WHEN 'business_delay' THEN 'El pedido no está listo en el negocio'
    ELSE 'Problema con el pedido'
  END;
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'drivers', ord.owner_id), 'Problema con un pedido',
    label || coalesce(': ' || left(nullif(btrim(coalesce(p_note, '')), ''), 100), ''),
    jsonb_build_object('type', 'order_incident', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  ord record;

  driver_name text;

BEGIN

  PERFORM public.driver_assert_can_take_order();



  SELECT o.business_id, o.kind, o.min_vehicle, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id, b."ownerId" AS owner_id INTO ord

  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id

  WHERE o.id = p_order_id FOR UPDATE OF o;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Pedido no encontrado';

  END IF;

  IF ord.owner_id = auth.uid() THEN

    RAISE EXCEPTION 'No puedes tomar como independiente un pedido de tu propio negocio: asígnalo a un repartidor del negocio';

  END IF;

  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN

    RAISE EXCEPTION 'Este pedido requiere un vehículo más grande que el que tienes en uso';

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

    public.business_notify_targets(ord.business_id, 'drivers', ord.notify_id),

    CASE WHEN ord.kind = 'errand' THEN 'Tu mandado fue tomado' ELSE 'Repartidor asignado' END,

    driver_name || ' tomó ' || CASE WHEN ord.kind = 'errand' THEN 'tu mandado' ELSE 'el pedido' END,

    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)

  );

END $function$;

CREATE OR REPLACE FUNCTION public.orders_auto_assign()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  chosen uuid;
  offered integer := 0;
BEGIN
  IF NEW.fulfillment <> 'delivery' THEN
    RETURN NEW; -- recoger en tienda o servicio: no hay repartidor
  END IF;
  SELECT "ownerId", "autoAssignDrivers", "autoAssignIndependents" INTO biz
  FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND OR NOT (biz."autoAssignDrivers" OR biz."autoAssignIndependents") THEN
    RETURN NEW;
  END IF;

  IF biz."autoAssignDrivers" THEN
    chosen := public.pick_auto_driver(NEW.business_id);
    IF chosen IS NOT NULL THEN
      UPDATE public.orders
      SET status = 'assigned', driver_id = chosen, driver_type = 'business'
      WHERE id = NEW.id AND status = 'accepted';
      RETURN NEW;
    END IF;
  END IF;

  IF biz."autoAssignIndependents" THEN
    offered := public.offer_to_independents(NEW.id);
  END IF;

  IF offered = 0 THEN
    PERFORM public.send_push(
      public.business_notify_targets(NEW.business_id, 'drivers'),
      'Sin repartidor disponible',
      'El pedido quedó visible para repartidores independientes',
      jsonb_build_object('type', 'no_driver', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_push_driver_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  errand boolean := NEW.kind = 'errand';
  target uuid;       -- a quien se avisa del avance: el dueno o, en un mandado, el cliente
  label text;
BEGIN
  IF errand THEN
    target := NEW.client_id;
    label := 'Mandado';
  ELSE
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
    IF NOT FOUND THEN
      RETURN NEW;
    END IF;
    target := biz."ownerId";
    label := biz.name;
  END IF;

  -- El dueno asigna a un repartidor propio.
  IF OLD.status = 'accepted' AND NEW.status = 'assigned' AND NEW.driver_type = 'business' THEN
    PERFORM public.send_push(
      ARRAY[NEW.driver_id], 'Pedido asignado',
      label || ' · ' || NEW.delivery_address_text,
      jsonb_build_object('type', 'order_assigned', 'orderId', NEW.id)
    );
  -- Se lo quitan o lo cancelan con el repartidor ya asignado.
  ELSIF OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
        AND auth.uid() IS DISTINCT FROM OLD.driver_id
        AND NEW.status IN ('accepted', 'cancelled') THEN
    PERFORM public.send_push(
      ARRAY[OLD.driver_id],
      CASE WHEN NEW.status = 'cancelled' THEN 'Pedido cancelado' ELSE 'Pedido liberado' END,
      CASE
        WHEN errand THEN 'El cliente canceló el mandado'
        WHEN NEW.status = 'cancelled' THEN label || ' canceló el pedido'
        ELSE label || ' te quitó el pedido'
      END,
      jsonb_build_object('type', 'order_unassigned', 'orderId', NEW.id)
    );
  -- El repartidor avanza el pedido.
  ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    PERFORM public.send_push(
      public.business_notify_targets(NEW.business_id, 'drivers', target),
      CASE WHEN errand THEN 'Tu mandado va en camino' ELSE 'Pedido en camino' END,
      CASE WHEN errand THEN 'El repartidor ya va de regreso con tu mandado'
        ELSE 'Ya salió a entregar el pedido de ' || coalesce(NEW.client_name, 'tu cliente') END,
      jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
    );
  ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
    PERFORM public.send_push(
      public.business_notify_targets(NEW.business_id, 'drivers', target),
      CASE WHEN errand THEN 'Mandado entregado' ELSE 'Pedido entregado' END,
      CASE WHEN errand THEN 'Tu mandado fue entregado'
        ELSE 'Se entregó el pedido de ' || coalesce(NEW.client_name, 'tu cliente') END,
      jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.business_drivers_push_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  biz record;

  driver_name text;

BEGIN

  IF TG_OP = 'INSERT' THEN

    SELECT name INTO biz FROM public.businesses WHERE id = NEW.business_id;

    PERFORM public.send_push(

      ARRAY[NEW.driver_id], 'Invitación de un negocio',

      coalesce(biz.name, 'Un negocio') || ' quiere agregarte como repartidor',

      jsonb_build_object('type', 'driver_invitation')

    );

    RETURN NEW;

  END IF;



  IF TG_OP = 'UPDATE' THEN

    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;

    SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = NEW.driver_id;

    PERFORM public.send_push(

      public.business_notify_targets(NEW.business_id, 'drivers'), 'Repartidor vinculado',

      driver_name || ' aceptó unirse a ' || biz.name,

      jsonb_build_object('type', 'driver_accepted')

    );

    RETURN NEW;

  END IF;



  -- DELETE: solo avisa si lo hizo el propio repartidor (rechazar o salirse).

  IF auth.uid() IS NOT DISTINCT FROM OLD.driver_id THEN

    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = OLD.business_id;

    IF FOUND THEN

      SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = OLD.driver_id;

      PERFORM public.send_push(

        public.business_notify_targets(OLD.business_id, 'drivers'),

        CASE WHEN OLD.status = 'pending' THEN 'Invitación rechazada' ELSE 'Repartidor se salió' END,

        CASE WHEN OLD.status = 'pending'

          THEN driver_name || ' rechazó unirse a ' || biz.name

          ELSE driver_name || ' ya no es repartidor de ' || biz.name END,

        jsonb_build_object('type', 'driver_left')

      );

    END IF;

  END IF;

  RETURN OLD;

END $function$;


-- ---------- 10. Administracion: equipo de un negocio ----------
CREATE OR REPLACE FUNCTION public.app_admin_business_staff(p_business uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN jsonb_build_object(
    'max_staff', (SELECT max_staff FROM public.businesses WHERE id = p_business),
    'staff', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', s.id, 'user_id', s.user_id, 'name', u.name, 'email', u.email, 'phone', u.phone,
               'status', s.status, 'permissions', s.permissions, 'created_at', s.created_at) ORDER BY s.created_at)
      FROM public.business_staff s JOIN public.users u ON u.id = s.user_id WHERE s.business_id = p_business), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.app_admin_business_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_business_staff(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_set_staff_limit(p_business uuid, p_limit integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
BEGIN
  PERFORM public.assert_admin();
  IF p_limit IS NULL OR p_limit NOT BETWEEN 0 AND 1000 THEN
    RAISE EXCEPTION 'El límite debe estar entre 0 y 1000';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET max_staff = p_limit WHERE id = p_business;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('coco.business_admin', 'off', true);
  IF n = 0 THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.admin_log('staff_limit_changed', 'business', p_business::text, jsonb_build_object('limit', p_limit));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_staff_limit(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_staff_limit(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_set_staff_status(p_link uuid, p_suspend boolean, p_note text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link record;
  biz record;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO link FROM public.business_staff WHERE id = p_link AND status IN ('active', 'suspended') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;
  UPDATE public.business_staff SET status = CASE WHEN p_suspend THEN 'suspended' ELSE 'active' END,
         suspended_note = CASE WHEN p_suspend THEN nullif(btrim(coalesce(p_note, '')), '') END
  WHERE id = p_link;
  SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = link.business_id;
  PERFORM public.send_push(ARRAY[link.user_id],
    CASE WHEN p_suspend THEN 'Tu acceso al negocio fue suspendido' ELSE 'Tu acceso al negocio se restableció' END,
    CASE WHEN p_suspend THEN 'La plataforma suspendió tu acceso como trabajador de ' || biz.name || '.' ELSE 'Ya puedes volver a trabajar en ' || biz.name || '.' END,
    jsonb_build_object('type', 'staff_status'));
  PERFORM public.send_push(ARRAY[biz."ownerId"],
    CASE WHEN p_suspend THEN 'Un trabajador fue suspendido' ELSE 'Un trabajador fue restablecido' END,
    (SELECT coalesce(name, 'Un trabajador') FROM public.users WHERE id = link.user_id) || CASE WHEN p_suspend THEN ' quedó suspendido por la plataforma.' ELSE ' puede volver a trabajar.' END,
    jsonb_build_object('type', 'staff_status'));
  PERFORM public.admin_log(CASE WHEN p_suspend THEN 'staff_suspended' ELSE 'staff_reinstated' END, 'business_staff', p_link::text,
                           jsonb_build_object('note', p_note, 'business', link.business_id));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_staff_status(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_staff_status(uuid, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_warn_business(p_business uuid, p_message text, p_link uuid DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  msg text := btrim(coalesce(p_message, ''));
  owner_id uuid;
BEGIN
  PERFORM public.assert_admin();
  IF char_length(msg) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Escribe el aviso (entre 5 y 500 caracteres)';
  END IF;
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = p_business;
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.send_push(ARRAY[owner_id], 'Aviso de la plataforma', msg,
    jsonb_build_object('type', 'business_warning', 'businessId', p_business));
  PERFORM public.admin_log('business_warned', 'business', p_business::text, jsonb_build_object('message', msg, 'staff_link', p_link));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_warn_business(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_warn_business(uuid, text, uuid) TO authenticated;
