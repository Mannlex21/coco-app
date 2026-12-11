-- Aprobación de repartidores y requisitos para ponerse En línea.
--   * user_roles.approval: 'pending' | 'approved' | 'rejected'. Los repartidores que ya existían quedan 'approved'
--     (valor por defecto al crear la columna); todo rol 'driver' NUEVO nace 'pending' (trigger) y lo revisa el
--     administrador en app-admin → Pendientes → Repartidores.
--   * Para estar En línea (driver_availability.is_online) hace falta: cuenta no suspendida, rol de repartidor
--     APROBADO y al menos un vehículo. Lo exige la base, no solo la app.
--   * Al rechazar, o al borrar el último vehículo, el repartidor pasa a fuera de línea.
ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS approval text NOT NULL DEFAULT 'approved'
    CONSTRAINT user_roles_approval_check CHECK (approval IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reject_reason text;

CREATE OR REPLACE FUNCTION public.user_roles_driver_pending() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.role = 'driver' THEN
    NEW.approval := 'pending';
    NEW.reviewed_at := NULL;
    NEW.reject_reason := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.user_roles_driver_pending() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS user_roles_driver_pending ON public.user_roles;
CREATE TRIGGER user_roles_driver_pending BEFORE INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.user_roles_driver_pending();

-- ---------- requisitos para estar En línea ----------
CREATE OR REPLACE FUNCTION public.driver_availability_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_online THEN
    IF EXISTS (
      SELECT 1 FROM public.users WHERE id = NEW.driver_id AND (status = 'suspended' OR NOT public.has_role(id, 'driver'))
    ) THEN
      RAISE EXCEPTION 'Tu cuenta está suspendida';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles WHERE user_id = NEW.driver_id AND role = 'driver' AND approval = 'approved'
    ) THEN
      RAISE EXCEPTION 'Tu cuenta de repartidor aún no ha sido aprobada';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = NEW.driver_id) THEN
      RAISE EXCEPTION 'Registra un vehículo para ponerte en línea';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_availability_guard() FROM PUBLIC, anon, authenticated;

-- Al borrar el último vehículo, fuera de línea.
CREATE OR REPLACE FUNCTION public.driver_delete_vehicle(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v record;
BEGIN
  SELECT is_active INTO v FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF v.is_active AND NOT EXISTS (
    SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND is_active AND id <> p_id
  ) THEN
    IF EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid() AND id <> p_id) THEN
      RAISE EXCEPTION 'Es tu único vehículo activo: activa otro antes de borrarlo';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
    ) THEN
      RAISE EXCEPTION 'Termina tus pedidos en curso antes de borrar tu vehículo';
    END IF;
  END IF;
  DELETE FROM public.driver_vehicles WHERE id = p_id;
  IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid()) THEN
    UPDATE public.driver_availability SET is_online = false WHERE driver_id = auth.uid() AND is_online;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.driver_delete_vehicle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_delete_vehicle(uuid) TO authenticated;

-- Los repartidores en línea que hoy no cumplen (sin vehículo) pasan a fuera de línea.
UPDATE public.driver_availability a SET is_online = false
WHERE a.is_online AND NOT EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = a.driver_id);

-- ---------- administración ----------
-- Solicitudes por revisar (primero) y rechazadas; un rechazo se puede revertir aprobando después.
CREATE OR REPLACE FUNCTION public.app_admin_driver_requests(p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
  RETURNS TABLE (user_id uuid, name text, email text, phone text, approval text, reject_reason text, vehicles text, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT u.id, u.name, u.email, u.phone, r.approval, r.reject_reason,
         (SELECT string_agg(v.type, ', ' ORDER BY v.created_at) FROM public.driver_vehicles v WHERE v.driver_id = u.id),
         r.created_at
  FROM public.user_roles r JOIN public.users u ON u.id = r.user_id
  WHERE r.role = 'driver' AND r.approval IN ('pending', 'rejected')
  ORDER BY (r.approval = 'pending') DESC, r.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_driver_requests(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_driver_requests(integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_review_driver(p_user uuid, p_approve boolean, p_reason text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.user_roles
  SET approval = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      reviewed_at = now(),
      reject_reason = CASE WHEN p_approve THEN NULL ELSE reason END
  WHERE user_id = p_user AND role = 'driver';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repartidor no encontrado';
  END IF;
  IF NOT p_approve THEN
    UPDATE public.driver_availability SET is_online = false WHERE driver_id = p_user AND is_online;
  END IF;
  PERFORM public.admin_log('driver_review', 'user', p_user::text,
    jsonb_build_object('approved', p_approve, 'reason', reason));
  PERFORM public.send_push(
    ARRAY[p_user],
    CASE WHEN p_approve THEN 'Cuenta de repartidor aprobada' ELSE 'Cuenta de repartidor rechazada' END,
    CASE WHEN p_approve THEN 'Ya puedes ponerte En línea y recibir pedidos.'
         ELSE coalesce('Motivo: ' || reason, 'Tu solicitud no fue aprobada.') END,
    jsonb_build_object('type', 'account_status')
  );
END $$;
REVOKE ALL ON FUNCTION public.app_admin_review_driver(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_review_driver(uuid, boolean, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
