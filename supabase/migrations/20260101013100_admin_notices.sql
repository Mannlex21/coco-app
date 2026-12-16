-- Avisos automaticos al administrador. Cada uno se apaga por cuenta con users.notification_prefs,
-- que send_push ya respeta: admin_approval, admin_receipt, admin_report y admin_access.

CREATE OR REPLACE FUNCTION public.notify_admins(p_type text, p_title text, p_body text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  -- Nunca se avisa a quien ejecuta la accion.
  PERFORM public.send_push(
    ARRAY(SELECT u.id FROM public.users u
          WHERE coalesce(u.status, 'active') = 'active' AND u.id IS DISTINCT FROM auth.uid()
            AND (u.role = 'admin' OR EXISTS (SELECT 1 FROM public.user_roles r
                 WHERE r.user_id = u.id AND r.role = 'admin' AND r.status = 'active'))),
    p_title, p_body, jsonb_build_object('type', p_type));
END $$;
REVOKE ALL ON FUNCTION public.notify_admins(text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_notices_trigger() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
BEGIN
  IF TG_TABLE_NAME = 'businesses' THEN
    IF n ->> 'status' = 'pending_approval' AND o ->> 'status' IS DISTINCT FROM 'pending_approval' THEN
      PERFORM public.notify_admins('admin_approval', 'Negocio por aprobar', (n ->> 'name') || ' espera tu revisión.');
    END IF;
  ELSIF TG_TABLE_NAME = 'user_roles' THEN
    IF n ->> 'role' = 'driver' AND n ->> 'approval' = 'pending' AND o ->> 'approval' IS DISTINCT FROM 'pending' THEN
      PERFORM public.notify_admins('admin_approval', 'Repartidor por aprobar',
        coalesce((SELECT coalesce(u.name, u.email) FROM public.users u WHERE u.id = (n ->> 'user_id')::uuid), 'Alguien')
          || ' espera tu revisión.');
    END IF;
  ELSIF TG_TABLE_NAME = 'payment_receipts' THEN
    PERFORM public.notify_admins('admin_receipt', 'Comprobante por revisar',
      'Llegó un pago de $' || to_char((n ->> 'amount')::numeric, 'FM999999990.00') || '.');
  ELSIF TG_TABLE_NAME = 'load_reports' THEN
    PERFORM public.notify_admins('admin_report', 'Carga que no coincide', 'Un repartidor reportó un flete.');
  ELSIF TG_TABLE_NAME = 'errand_extras' THEN
    IF n ->> 'wait_reported_at' IS NOT NULL AND o ->> 'wait_reported_at' IS NULL THEN
      PERFORM public.notify_admins('admin_report', 'Espera reportada', 'Un cliente reportó el tiempo de espera de un mandado.');
    END IF;
  ELSIF TG_TABLE_NAME = 'admin_access_requests' THEN
    PERFORM public.notify_admins('admin_access', 'Solicitud de administrador',
      coalesce((SELECT u.email FROM public.users u WHERE u.id = (n ->> 'user_id')::uuid), 'Una cuenta')
        || ' pide acceso de administración.');
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS admin_notices ON public.businesses;
CREATE TRIGGER admin_notices AFTER INSERT OR UPDATE OF status ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();
DROP TRIGGER IF EXISTS admin_notices ON public.user_roles;
CREATE TRIGGER admin_notices AFTER INSERT OR UPDATE OF approval ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();
DROP TRIGGER IF EXISTS admin_notices ON public.payment_receipts;
CREATE TRIGGER admin_notices AFTER INSERT ON public.payment_receipts
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();
DROP TRIGGER IF EXISTS admin_notices ON public.load_reports;
CREATE TRIGGER admin_notices AFTER INSERT ON public.load_reports
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();
DROP TRIGGER IF EXISTS admin_notices ON public.errand_extras;
CREATE TRIGGER admin_notices AFTER UPDATE OF wait_reported_at ON public.errand_extras
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();
DROP TRIGGER IF EXISTS admin_notices ON public.admin_access_requests;
CREATE TRIGGER admin_notices AFTER INSERT ON public.admin_access_requests
  FOR EACH ROW EXECUTE FUNCTION public.admin_notices_trigger();

CREATE OR REPLACE FUNCTION public.app_admin_notice_prefs() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT coalesce(u.notification_prefs, '{}'::jsonb) FROM public.users u WHERE u.id = auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_notice(p_type text, p_on boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_type IS NULL OR p_type NOT IN ('admin_approval', 'admin_receipt', 'admin_report', 'admin_access') OR p_on IS NULL THEN
    RAISE EXCEPTION 'Aviso no válido';
  END IF;
  UPDATE public.users
  SET notification_prefs = coalesce(notification_prefs, '{}'::jsonb) || jsonb_build_object(p_type, p_on)
  WHERE id = auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.app_admin_notice_prefs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_notice_prefs() TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_set_notice(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_notice(text, boolean) TO authenticated;
