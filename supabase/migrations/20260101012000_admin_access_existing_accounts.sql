-- Acceso de administración para cualquier cuenta verificada (correo o Google), con aprobación de un administrador.
--   * Una cuenta que ya usa las apps de cliente, negocio o repartidor NO se verifica otra vez: entra a la app de
--     administración, queda como solicitud y un administrador ya dentro la aprueba. Conserva sus otras apps:
--     el rol 'admin' se agrega a user_roles en lugar de reemplazar users.role.
--   * Una cuenta sin otros roles (nueva) sigue como antes: al aprobarla users.role = 'admin' (solo administración).
--
-- Rollback: restaurar is_admin(), request_admin_access() y app_admin_review_access() de 20260101004400 / 011900;
-- DELETE FROM public.user_roles WHERE role = 'admin'; y volver a poner el CHECK de user_roles sin 'admin'.

ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_role_check CHECK (role IN ('client', 'driver', 'business', 'admin'));

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND coalesce(u.status, 'active') = 'active'
      AND (u.role = 'admin'
           OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin' AND r.status = 'active'))
  )
$$;

-- La llama la app de administración cuando entra una cuenta que no es admin. Una sesión ya implica correo verificado
-- (con «Confirm email» activo Supabase no deja iniciar sin confirmar), así que no se pide verificar de nuevo.
CREATE OR REPLACE FUNCTION public.request_admin_access() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  acc record;
  st text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT role, status INTO acc FROM public.users WHERE id = uid;
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  IF public.is_admin() THEN RETURN 'approved'; END IF;
  IF coalesce(acc.status, 'active') = 'suspended' THEN RETURN 'denied'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid AND email_confirmed_at IS NOT NULL) THEN RETURN 'denied'; END IF;
  INSERT INTO public.admin_access_requests (user_id) VALUES (uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT status INTO st FROM public.admin_access_requests WHERE user_id = uid;
  RETURN st;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_review_access(p_user uuid, p_approve boolean, p_reason text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_user = auth.uid() THEN
    RAISE EXCEPTION 'No puedes revisar tu propia solicitud';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_access_requests WHERE user_id = p_user AND status IN ('pending', 'rejected')) THEN
    RAISE EXCEPTION 'Solicitud no encontrada';
  END IF;
  IF p_approve THEN
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role <> 'admin') THEN
      -- Cuenta en uso: conserva sus apps y suma administración.
      INSERT INTO public.user_roles (user_id, role) VALUES (p_user, 'admin') ON CONFLICT DO NOTHING;
    ELSE
      PERFORM set_config('coco.business_admin', 'on', true);
      UPDATE public.users SET role = 'admin' WHERE id = p_user;
      PERFORM set_config('coco.business_admin', 'off', true);
    END IF;
    UPDATE public.admin_access_requests
      SET status = 'approved', decided_at = now(), decided_by = auth.uid(), reject_reason = NULL
      WHERE user_id = p_user;
  ELSE
    UPDATE public.admin_access_requests
      SET status = 'rejected', decided_at = now(), decided_by = auth.uid(), reject_reason = nullif(btrim(p_reason), '')
      WHERE user_id = p_user;
  END IF;
  PERFORM public.admin_log(CASE WHEN p_approve THEN 'approve_admin_access' ELSE 'reject_admin_access' END,
                           'user', p_user::text, jsonb_build_object('reason', p_reason));
END $$;
