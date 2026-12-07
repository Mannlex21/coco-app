-- Una misma cuenta puede usar varias apps (cliente, repartidor, negocio) y ver en cada una lo suyo.
--   * public.user_roles guarda los roles de la cuenta; users.role queda como rol principal (el primero que
--     se reclama) y sigue siendo el unico lugar donde vive 'admin'. 'admin' nunca esta en user_roles.
--   * Una app agrega su rol a la cuenta al entrar (ensure_my_role). Sustituye a claim_google_role.
--   * Dos tipos de suspension:
--       - GLOBAL: users.status = 'suspended'. La cuenta no puede entrar a ninguna app.
--       - ESPECIFICA: user_roles.status = 'suspended'. Solo pierde ese rol; en las demas apps sigue igual.
--   * Los permisos (repartidor, cliente, ofertas) preguntan has_role(): rol presente, activo y cuenta no
--     suspendida. Las lecturas del panel admin usan account_has_role(): rol presente, sin mirar estado.

-- ---------- 1. Tabla y consultas ----------
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('client', 'driver', 'business')),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);
CREATE INDEX IF NOT EXISTS user_roles_role_idx ON public.user_roles (role);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_roles_select ON public.user_roles;
CREATE POLICY user_roles_select ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
-- Sin politicas de escritura: solo se modifica con las funciones de abajo.

-- Rol presente y activo, y cuenta no suspendida globalmente.
CREATE OR REPLACE FUNCTION public.has_role(p_user uuid, p_role text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.users u ON u.id = r.user_id
    WHERE r.user_id = p_user AND r.role = p_role AND r.status = 'active'
      AND coalesce(u.status, 'active') <> 'suspended'
  )
$$;
-- Rol presente, sin importar su estado (para listados del panel admin).
CREATE OR REPLACE FUNCTION public.account_has_role(p_user uuid, p_role text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role = p_role) $$;
REVOKE ALL ON FUNCTION public.has_role(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.account_has_role(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------- 2. Datos existentes ----------
INSERT INTO public.user_roles (user_id, role)
SELECT id, role FROM public.users WHERE role IN ('client', 'driver', 'business')
ON CONFLICT DO NOTHING;

-- Las cuentas de Google de las pruebas nacieron con el rol por defecto 'business' sin haberlo elegido.
DELETE FROM public.user_roles r
USING auth.users au
WHERE r.user_id = au.id AND r.role = 'business' AND au.raw_app_meta_data->>'provider' = 'google'
  AND NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b."ownerId" = r.user_id);

-- ---------- 3. Alta de cuentas y reclamo de rol ----------
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  meta_role text := NEW.raw_user_meta_data->>'role';
BEGIN
  INSERT INTO public.users (id, email, name, role)
  VALUES (
    NEW.id, NEW.email, NEW.raw_user_meta_data->>'name',
    CASE WHEN meta_role IN ('client', 'driver', 'business') THEN meta_role ELSE 'business' END
  );
  -- Registro con correo: el rol viene en la metadata. Con Google no viene y lo reclama la app (ensure_my_role).
  IF meta_role IN ('client', 'driver', 'business') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, meta_role);
  END IF;
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.claim_google_role(text);
CREATE OR REPLACE FUNCTION public.ensure_my_role(p_role text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  acc record;
BEGIN
  IF p_role NOT IN ('client', 'driver', 'business') THEN
    RAISE EXCEPTION 'Rol no permitido';
  END IF;
  SELECT role, status INTO acc FROM public.users WHERE id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cuenta no encontrada';
  END IF;
  IF acc.role = 'admin' THEN
    RAISE EXCEPTION 'Las cuentas de administración no usan esta app';
  END IF;
  IF coalesce(acc.status, 'active') = 'suspended' THEN
    RAISE EXCEPTION 'Cuenta suspendida';
  END IF;
  -- Primer rol de la cuenta: pasa a ser el principal (antes solo tenia el valor por defecto del alta).
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.users SET role = p_role WHERE id = auth.uid();
    PERFORM set_config('coco.business_admin', 'off', true);
  END IF;
  -- Si ya existe (incluso suspendido) no se toca: una suspension especifica no se evade volviendo a entrar.
  INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), p_role) ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.ensure_my_role(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_my_role(text) TO authenticated;

-- ---------- 4. Permisos que dependian de users.role ----------
CREATE OR REPLACE FUNCTION public.is_driver() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT public.has_role(auth.uid(), 'driver') $$;

-- El resto se reescribe sobre la definicion vigente en la base (asi no se copian cuerpos largos que otra
-- migracion pudo haber cambiado). Si alguna sustitucion no encuentra su texto, la migracion falla entera.
CREATE FUNCTION pg_temp.patch_fn(p_name text, p_from text, p_to text) RETURNS void
  LANGUAGE plpgsql AS $f$
DECLARE
  r record;
  d text;
  n text;
  found_any boolean := false;
BEGIN
  FOR r IN SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = p_name LOOP
    found_any := true;
    d := pg_get_functiondef(r.oid);
    n := regexp_replace(d, p_from, p_to, 'g');
    IF n = d THEN
      RAISE EXCEPTION 'No se pudo reescribir %: no se encontro %', p_name, p_from;
    END IF;
    EXECUTE n;
  END LOOP;
  IF NOT found_any THEN
    RAISE EXCEPTION 'No existe la funcion %', p_name;
  END IF;
END $f$;

-- Panel admin: conteos por rol y cuentas con alguna suspension (global o de un rol).
SELECT pg_temp.patch_fn('app_admin_dashboard',
  'FROM public\.users WHERE role = ''(client|business|driver)''', 'FROM public.user_roles WHERE role = ''\1''');
SELECT pg_temp.patch_fn('app_admin_dashboard',
  '\(SELECT count\(\*\) FROM public\.users WHERE status = ''suspended''\)',
  '(SELECT count(*) FROM public.users u WHERE u.status = ''suspended'' OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = ''suspended''))');

-- Panel admin: pedidos de un usuario (suma los de cada rol que tenga), filtro por rol y estado.
SELECT pg_temp.patch_fn('app_admin_users', 'CASE WHEN u\.role = ''driver'' THEN .*? ELSE 0 END',
  '(SELECT count(*) FROM public.orders o WHERE (public.account_has_role(u.id, ''driver'') AND o.driver_id = u.id AND o.status = ''delivered'') OR (public.account_has_role(u.id, ''client'') AND o.client_id = u.id))::integer');
SELECT pg_temp.patch_fn('app_admin_users', '\(p_role IS NULL OR u\.role = p_role\)',
  '(p_role IS NULL OR u.role = p_role OR public.account_has_role(u.id, p_role))');
SELECT pg_temp.patch_fn('app_admin_users', '\(p_status IS NULL OR coalesce\(u\.status, ''active''\) = p_status\)',
  '(p_status IS NULL OR coalesce(u.status, ''active'') = p_status OR (p_status = ''suspended'' AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = ''suspended'')))');
-- En el listado, una cuenta con algun rol suspendido (y la cuenta activa) se marca 'partial'.
SELECT pg_temp.patch_fn('app_admin_users', 'coalesce\(u\.status, ''active''\)::text',
  '(CASE WHEN coalesce(u.status, ''active'') = ''suspended'' THEN ''suspended'' WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = ''suspended'') THEN ''partial'' ELSE ''active'' END)::text');
SELECT pg_temp.patch_fn('app_admin_user_detail', 'CASE WHEN u\.role = ''driver'' THEN .*? ELSE 0 END',
  '(SELECT count(*) FROM public.orders o WHERE (public.account_has_role(u.id, ''driver'') AND o.driver_id = u.id AND o.status = ''delivered'') OR (public.account_has_role(u.id, ''client'') AND o.client_id = u.id))::integer');

-- Repartidores: disponibles, que pueden conectarse y los propios que se asignan solos.
SELECT pg_temp.patch_fn('available_independents', 'u\.role = ''driver''', 'public.has_role(u.id, ''driver'')');
SELECT pg_temp.patch_fn('driver_availability_guard',
  'SELECT 1 FROM public\.users WHERE id = NEW\.driver_id AND status = ''suspended''',
  'SELECT 1 FROM public.users WHERE id = NEW.driver_id AND (status = ''suspended'' OR NOT public.has_role(id, ''driver''))');
SELECT pg_temp.patch_fn('expire_stale_drivers',
  'OR EXISTS \(SELECT 1 FROM public\.users u WHERE u\.id = a\.driver_id AND u\.status = ''suspended''\)',
  'OR NOT public.has_role(a.driver_id, ''driver'')');
SELECT pg_temp.patch_fn('pick_auto_driver',
  'JOIN public\.users u ON u\.id = bd\.driver_id AND u\.status <> ''suspended''',
  'JOIN public.users u ON u.id = bd.driver_id AND u.status <> ''suspended'' AND public.has_role(u.id, ''driver'')');
-- Clientes: quien puede pedir un mandado.
SELECT pg_temp.patch_fn('create_errand', 'AND role = ''client''', 'AND public.has_role(id, ''client'')');

-- ---------- 5. Suspension global o por rol (panel admin) ----------
DROP FUNCTION IF EXISTS public.app_admin_set_user_status(uuid, text);
CREATE OR REPLACE FUNCTION public.app_admin_set_user_status(p_id uuid, p_status text, p_role text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  label text;
BEGIN
  PERFORM public.assert_admin();
  IF p_id = auth.uid() THEN
    RAISE EXCEPTION 'No puedes cambiar el estado de tu propia cuenta';
  END IF;
  IF p_role IS NULL THEN
    -- Global: la cuenta no entra a ninguna app.
    PERFORM public.admin_set_user_status(p_id, p_status);
  ELSE
    -- Especifica: solo ese rol.
    IF p_status NOT IN ('active', 'suspended') THEN
      RAISE EXCEPTION 'Estado no válido: usa active o suspended';
    END IF;
    IF p_role NOT IN ('client', 'driver', 'business') THEN
      RAISE EXCEPTION 'Rol no válido';
    END IF;
    UPDATE public.user_roles SET status = p_status WHERE user_id = p_id AND role = p_role;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La cuenta no usa ese rol';
    END IF;
    label := CASE p_role WHEN 'client' THEN 'cliente' WHEN 'driver' THEN 'repartidor' ELSE 'negocio' END;
    IF p_role = 'driver' AND p_status = 'suspended' THEN
      UPDATE public.driver_availability SET is_online = false WHERE driver_id = p_id;
    END IF;
    PERFORM public.send_push(
      ARRAY[p_id],
      CASE WHEN p_status = 'suspended' THEN 'Acceso suspendido' ELSE 'Acceso reactivado' END,
      CASE WHEN p_status = 'suspended'
        THEN 'Tu acceso como ' || label || ' fue suspendido. Contacta a soporte.'
        ELSE 'Ya puedes volver a usar la app de ' || label || '.' END,
      jsonb_build_object('type', 'account_status'));
  END IF;
  PERFORM public.admin_log('user_status', 'user', p_id::text, jsonb_build_object('status', p_status, 'role', p_role));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_user_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_user_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_user_roles(p_id uuid) RETURNS TABLE (role text, status text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY SELECT r.role, r.status FROM public.user_roles r WHERE r.user_id = p_id ORDER BY r.created_at;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_user_roles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_user_roles(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
