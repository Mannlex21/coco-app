-- 1) Un solo método de acceso por cuenta, 2) nombre y foto de Google al crear la cuenta,
-- 3) acceso de administración con Google sujeto a aprobación de un administrador.
--
-- Rollback: DROP TRIGGER block_cross_method_identity ON auth.identities; restaurar handle_new_user de
-- 20260101004800_multi_role_accounts.sql; DROP TABLE public.admin_access_requests CASCADE y las 3 funciones.

-- =========================================================================================
-- 1. Cuenta con correo y contraseña: no se le puede vincular Google (y la inversa ya la frena
--    Supabase: registrar con correo un correo de Google no crea ni vincula nada).
--    Las cuentas que ya tienen ambos métodos no se tocan: solo se bloquea el vínculo nuevo.
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.block_cross_method_identity() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.provider <> 'email'
     AND EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = NEW.user_id AND i.provider = 'email') THEN
    RAISE EXCEPTION 'EMAIL_ACCOUNT_EXISTS: este correo ya tiene una cuenta con contraseña';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.block_cross_method_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_cross_method_identity ON auth.identities;
CREATE TRIGGER block_cross_method_identity
  BEFORE INSERT ON auth.identities
  FOR EACH ROW EXECUTE FUNCTION public.block_cross_method_identity();

-- =========================================================================================
-- 2. Nombre y foto de Google. Solo si la cuenta nace por Google (la metadata de un registro con
--    correo la escribe el propio usuario). El teléfono no lo da Google sin un permiso sensible
--    que exige verificar la app: el usuario lo captura en su perfil.
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  meta_role text := NEW.raw_user_meta_data->>'role';
  is_google boolean := coalesce(NEW.raw_app_meta_data->>'provider', '') = 'google';
BEGIN
  INSERT INTO public.users (id, email, name, avatar_url, role)
  VALUES (
    NEW.id, NEW.email,
    CASE WHEN is_google THEN coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name')
         ELSE NEW.raw_user_meta_data->>'name' END,
    CASE WHEN is_google THEN coalesce(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture') END,
    CASE WHEN meta_role IN ('client', 'driver', 'business') THEN meta_role ELSE 'business' END
  );
  -- Registro con correo: el rol viene en la metadata. Con Google no viene y lo reclama la app (ensure_my_role).
  IF meta_role IN ('client', 'driver', 'business') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, meta_role);
  END IF;
  RETURN NEW;
END;
$$;

-- Cuentas de Google ya creadas sin nombre o sin foto.
UPDATE public.users u
SET name = coalesce(nullif(btrim(u.name), ''), a.raw_user_meta_data->>'full_name', a.raw_user_meta_data->>'name'),
    avatar_url = coalesce(nullif(u.avatar_url, ''), a.raw_user_meta_data->>'avatar_url', a.raw_user_meta_data->>'picture')
FROM auth.users a
WHERE a.id = u.id AND coalesce(a.raw_app_meta_data->>'provider', '') = 'google'
  AND (coalesce(btrim(u.name), '') = '' OR coalesce(u.avatar_url, '') = '');

-- =========================================================================================
-- 3. Acceso de administración con Google: la cuenta pide acceso y un administrador la aprueba.
-- =========================================================================================
CREATE TABLE IF NOT EXISTS public.admin_access_requests (
  user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reject_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz,
  decided_by    uuid
);
ALTER TABLE public.admin_access_requests ENABLE ROW LEVEL SECURITY;
-- Sin políticas: solo lo tocan las funciones de abajo.

-- La llama la app de administración cuando entra una cuenta que no es admin. Solo acepta cuentas de Google
-- recién creadas (sin ningún rol de cliente, negocio o repartidor): una cuenta en uso no se convierte en admin.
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
  IF acc.role = 'admin' THEN RETURN 'approved'; END IF;
  IF coalesce(acc.status, 'active') = 'suspended'
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = uid)
     OR NOT EXISTS (SELECT 1 FROM auth.identities WHERE user_id = uid AND provider = 'google') THEN
    RETURN 'denied';
  END IF;
  INSERT INTO public.admin_access_requests (user_id) VALUES (uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT status INTO st FROM public.admin_access_requests WHERE user_id = uid;
  RETURN st;
END $$;
REVOKE ALL ON FUNCTION public.request_admin_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_admin_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_access_requests(p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
  RETURNS TABLE (user_id uuid, name text, email text, avatar_url text, status text, reject_reason text, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.user_id, u.name::text, u.email::text, u.avatar_url::text, r.status, r.reject_reason, r.created_at
  FROM public.admin_access_requests r JOIN public.users u ON u.id = r.user_id
  WHERE r.status IN ('pending', 'rejected')
  ORDER BY (r.status = 'pending') DESC, r.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_access_requests(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_access_requests(integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_review_access(p_user uuid, p_approve boolean, p_reason text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF NOT EXISTS (SELECT 1 FROM public.admin_access_requests WHERE user_id = p_user AND status IN ('pending', 'rejected')) THEN
    RAISE EXCEPTION 'Solicitud no encontrada';
  END IF;
  IF p_approve THEN
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user) THEN
      RAISE EXCEPTION 'Esta cuenta ya se usa como cliente, negocio o repartidor y no puede ser administradora';
    END IF;
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.users SET role = 'admin' WHERE id = p_user;
    PERFORM set_config('coco.business_admin', 'off', true);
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
REVOKE ALL ON FUNCTION public.app_admin_review_access(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_review_access(uuid, boolean, text) TO authenticated;
