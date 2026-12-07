-- Aplicacion de administracion (app-admin).
--
-- Hasta ahora las funciones admin_* solo se podian ejecutar desde el SQL Editor (service_role).
-- Aqui se abre una puerta controlada para la app: el rol `users.role = 'admin'`.
--
--   * Las cuentas admin NO se auto-registran: handle_new_user nunca asigna 'admin'. Se crea el
--     usuario en Authentication y luego, desde el SQL Editor:
--       update public.users set role = 'admin' where email = 'tu-correo@dominio.com';
--     (protect_user_privileged_columns impide que un usuario cambie su propio rol).
--   * Las funciones admin_* originales siguen cerradas. La app usa envoltorios app_admin_* que
--     comprueban is_admin() en cada llamada y dejan huella en admin_audit_log.
--   * Las lecturas amplias (usuarios, negocios, pedidos, cortes, reportes) tambien pasan por
--     funciones: no se toca el RLS de ninguna tabla.

-- =========================================================================================
-- 1. Identidad de administrador
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin' AND coalesce(status, 'active') = 'active'
  )
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.assert_admin() RETURNS void
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso restringido a administradores';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_admin() FROM PUBLIC, anon, authenticated;

-- =========================================================================================
-- 2. Registro de actividad
-- =========================================================================================
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    uuid NOT NULL,
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON public.admin_audit_log (created_at DESC);
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
-- Sin politicas: solo lo leen y escriben las funciones de abajo.

CREATE OR REPLACE FUNCTION public.admin_log(p_action text, p_type text, p_id text, p_detail jsonb DEFAULT '{}'::jsonb)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, detail)
  VALUES (auth.uid(), p_action, p_type, p_id, coalesce(p_detail, '{}'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.admin_log(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_audit(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE (id uuid, admin_name text, action text, target_type text, target_id text, detail jsonb, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT l.id, coalesce(u.name, u.email, 'Administrador')::text, l.action, l.target_type, l.target_id, l.detail, l.created_at
  FROM public.admin_audit_log l LEFT JOIN public.users u ON u.id = l.admin_id
  ORDER BY l.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

-- =========================================================================================
-- 3. Resumen
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_dashboard() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Mexico_City')::date;
BEGIN
  PERFORM public.assert_admin();
  RETURN jsonb_build_object(
    'businesses_active',    (SELECT count(*) FROM public.businesses WHERE status = 'active'),
    'businesses_pending',   (SELECT count(*) FROM public.businesses WHERE status = 'pending_approval'),
    'businesses_suspended', (SELECT count(*) FROM public.businesses WHERE status = 'suspended'),
    'clients',              (SELECT count(*) FROM public.users WHERE role = 'client'),
    'owners',               (SELECT count(*) FROM public.users WHERE role = 'business'),
    'drivers',              (SELECT count(*) FROM public.users WHERE role = 'driver'),
    'drivers_online',       (SELECT count(*) FROM public.driver_availability WHERE is_online),
    'users_suspended',      (SELECT count(*) FROM public.users WHERE status = 'suspended'),
    'reports_open',         (SELECT count(*) FROM public.service_reports WHERE status = 'open'),
    'orders_today',         (SELECT count(*) FROM public.orders WHERE (created_at AT TIME ZONE 'America/Mexico_City')::date = today),
    'orders_active',        (SELECT count(*) FROM public.orders WHERE status IN ('pending', 'accepted', 'assigned', 'in_transit')),
    'orders_7d',            (SELECT count(*) FROM public.orders WHERE created_at >= now() - interval '7 days'),
    'delivered_7d',         (SELECT count(*) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),
    'gmv_7d',               (SELECT coalesce(sum(total), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),
    'fees_7d',              (SELECT coalesce(sum(platform_fee), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),
    'debt_total',           (SELECT coalesce(sum("weeklyDebt"), 0) FROM public.businesses),
    'businesses_in_debt',   (SELECT count(*) FROM public.businesses WHERE coalesce("weeklyDebt", 0) > 0)
  );
END $$;

-- =========================================================================================
-- 4. Negocios
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_businesses(
  p_search text DEFAULT NULL, p_status text DEFAULT NULL, p_sort text DEFAULT 'recent',
  p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, name text, category text, status text, phone text, address text, owner_id uuid, owner_name text,
  owner_email text, is_open boolean, weekly_debt numeric, total_orders integer, rating numeric, logo_url text,
  created_at timestamptz
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT b.id, b.name::text, b.category::text, b.status::text, b.phone::text, b.address::text, b."ownerId",
         u.name::text, u.email::text, coalesce(b."isOpen", false), coalesce(b."weeklyDebt", 0)::numeric,
         coalesce(b."totalOrders", 0)::integer, coalesce(b.rating, 0)::numeric, b."logoUrl"::text, b."createdAt"
  FROM public.businesses b LEFT JOIN public.users u ON u.id = b."ownerId"
  WHERE (p_status IS NULL OR b.status = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR b.name ILIKE '%' || btrim(p_search) || '%'
         OR u.name ILIKE '%' || btrim(p_search) || '%'
         OR u.email ILIKE '%' || btrim(p_search) || '%'
         OR b.phone ILIKE '%' || btrim(p_search) || '%')
  ORDER BY
    CASE WHEN p_sort = 'debt' THEN coalesce(b."weeklyDebt", 0) END DESC NULLS LAST,
    CASE WHEN p_sort = 'orders' THEN coalesce(b."totalOrders", 0) END DESC NULLS LAST,
    CASE WHEN p_sort = 'name' THEN b.name END ASC,
    b."createdAt" DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_business_detail(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz public.businesses;
  owner_row public.users;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO biz FROM public.businesses WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  SELECT * INTO owner_row FROM public.users WHERE id = biz."ownerId";
  RETURN jsonb_build_object(
    'id', biz.id,
    'name', biz.name,
    'description', biz.description,
    'category', biz.category,
    'status', biz.status,
    'phone', biz.phone,
    'address', biz.address,
    'logo_url', biz."logoUrl",
    'cover_url', biz."coverUrl",
    'is_open', coalesce(biz."isOpen", false),
    'fulfillment_modes', to_jsonb(biz.fulfillment_modes),
    'plan', biz.plan,
    'timezone', biz.timezone,
    'rating', biz.rating,
    'weekly_debt', coalesce(biz."weeklyDebt", 0),
    'last_payment_date', biz."lastPaymentDate",
    'payment_deadline', biz."paymentDeadline",
    'deposit_amount', biz.deposit_amount,
    'min_order', biz."minOrder",
    'delivery_mode', biz.delivery_mode,
    'free_shipping_min', biz.free_shipping_min,
    'free_shipping_sponsor', biz.free_shipping_sponsor,
    'created_at', biz."createdAt",
    'owner', jsonb_build_object('id', owner_row.id, 'name', owner_row.name, 'email', owner_row.email,
                                'phone', owner_row.phone, 'status', owner_row.status),
    'orders_total',     (SELECT count(*) FROM public.orders WHERE business_id = p_id),
    'orders_delivered', (SELECT count(*) FROM public.orders WHERE business_id = p_id AND status = 'delivered'),
    'orders_cancelled', (SELECT count(*) FROM public.orders WHERE business_id = p_id AND status = 'cancelled'),
    'orders_30d',       (SELECT count(*) FROM public.orders WHERE business_id = p_id AND created_at >= now() - interval '30 days'),
    'sales_30d',        (SELECT coalesce(sum(total), 0) FROM public.orders WHERE business_id = p_id AND status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '30 days'),
    'fees_total',       (SELECT coalesce(sum(platform_fee), 0) FROM public.orders WHERE business_id = p_id),
    'drivers_linked',   (SELECT count(*) FROM public.business_drivers WHERE business_id = p_id AND status = 'active'),
    'products',         (SELECT count(*) FROM public.products WHERE business_id = p_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_business_status(p_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  PERFORM public.admin_set_business_status(p_id, p_status);
  PERFORM public.admin_log('business_status', 'business', p_id::text, jsonb_build_object('status', p_status));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_reinstate_business(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  PERFORM public.admin_reinstate_business(p_id);
  PERFORM public.admin_log('business_reinstate', 'business', p_id::text);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_register_payment(p_id uuid, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  PERFORM public.admin_register_business_payment(p_id, p_amount);
  PERFORM public.admin_log('business_payment', 'business', p_id::text, jsonb_build_object('amount', p_amount));
END $$;

-- =========================================================================================
-- 5. Usuarios
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_users(
  p_search text DEFAULT NULL, p_role text DEFAULT NULL, p_status text DEFAULT NULL,
  p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, name text, email text, phone text, role text, status text, avatar_url text, created_at timestamptz,
  is_online boolean, orders_count integer
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT u.id, u.name::text, u.email::text, u.phone::text, u.role::text, coalesce(u.status, 'active')::text,
         u.avatar_url::text, u.created_at,
         coalesce(a.is_online, false),
         CASE WHEN u.role = 'driver' THEN (SELECT count(*) FROM public.orders o WHERE o.driver_id = u.id AND o.status = 'delivered')::integer
              WHEN u.role = 'client' THEN (SELECT count(*) FROM public.orders o WHERE o.client_id = u.id)::integer
              ELSE 0 END
  FROM public.users u LEFT JOIN public.driver_availability a ON a.driver_id = u.id
  WHERE (p_role IS NULL OR u.role = p_role)
    AND (p_status IS NULL OR coalesce(u.status, 'active') = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR u.name ILIKE '%' || btrim(p_search) || '%'
         OR u.email ILIKE '%' || btrim(p_search) || '%'
         OR u.phone ILIKE '%' || btrim(p_search) || '%')
  ORDER BY u.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_user_detail(p_id uuid)
  RETURNS TABLE (
    id uuid, name text, email text, phone text, role text, status text, avatar_url text, created_at timestamptz,
    is_online boolean, orders_count integer
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT u.id, u.name::text, u.email::text, u.phone::text, u.role::text, coalesce(u.status, 'active')::text,
         u.avatar_url::text, u.created_at,
         coalesce(a.is_online, false),
         CASE WHEN u.role = 'driver' THEN (SELECT count(*) FROM public.orders o WHERE o.driver_id = u.id AND o.status = 'delivered')::integer
              WHEN u.role = 'client' THEN (SELECT count(*) FROM public.orders o WHERE o.client_id = u.id)::integer
              ELSE 0 END
  FROM public.users u LEFT JOIN public.driver_availability a ON a.driver_id = u.id
  WHERE u.id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_user_status(p_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_id = auth.uid() THEN
    RAISE EXCEPTION 'No puedes cambiar el estado de tu propia cuenta';
  END IF;
  PERFORM public.admin_set_user_status(p_id, p_status);
  PERFORM public.admin_log('user_status', 'user', p_id::text, jsonb_build_object('status', p_status));
END $$;

-- =========================================================================================
-- 7. Reportes de citas
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_reports(p_status text DEFAULT 'open', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE (
    report_id uuid, order_id uuid, business_id uuid, business_name text, client_name text, client_phone text,
    deposit_amount numeric, deposit_refund text, refund_evidence_url text, reason text, status text,
    admin_note text, sanction_amount numeric, created_at timestamptz, resolved_at timestamptz
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, r.order_id, r.business_id, b.name::text, o.client_name::text, o.client_phone::text,
         o.deposit_amount::numeric, o.deposit_refund::text, o.refund_evidence_url::text, r.reason::text,
         r.status::text, r.admin_note::text, r.sanction_amount::numeric, r.created_at, r.resolved_at
  FROM public.service_reports r
  JOIN public.orders o ON o.id = r.order_id
  JOIN public.businesses b ON b.id = r.business_id
  WHERE p_status IS NULL OR r.status = p_status
  ORDER BY CASE WHEN r.status = 'open' THEN r.created_at END ASC NULLS LAST,
           coalesce(r.resolved_at, r.created_at) DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_resolve_report(
  p_id uuid, p_upheld boolean, p_note text, p_sanction numeric DEFAULT 0, p_suspend boolean DEFAULT false
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  PERFORM public.admin_resolve_service_report(p_id, p_upheld, p_note, p_sanction, p_suspend);
  PERFORM public.admin_log(CASE WHEN p_upheld THEN 'report_upheld' ELSE 'report_dismissed' END, 'report', p_id::text,
                           jsonb_build_object('note', p_note, 'sanction', p_sanction, 'suspend', p_suspend));
END $$;

-- =========================================================================================
-- 8. Pedidos (consulta)
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_orders(
  p_status text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, status text, kind text, fulfillment text, business_name text, client_name text, driver_name text,
  total numeric, platform_fee numeric, payment_status text, created_at timestamptz
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id, o.status::text, o.kind::text, o.fulfillment::text, b.name::text, o.client_name::text, d.name::text,
         o.total::numeric, o.platform_fee::numeric, o.payment_status::text, o.created_at
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  WHERE (p_status IS NULL
         OR (p_status = 'active' AND o.status IN ('pending', 'accepted', 'assigned', 'in_transit'))
         OR o.status = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR b.name ILIKE '%' || btrim(p_search) || '%'
         OR o.client_name ILIKE '%' || btrim(p_search) || '%'
         OR o.id::text ILIKE btrim(p_search) || '%')
  ORDER BY o.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

-- =========================================================================================
-- 9. Ingresos
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_revenue(p_from date, p_to date) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN jsonb_build_object(
    'services', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'business_id', r.business_id, 'business_name', r.business_name,
        'appointments', r.appointments, 'deposits', r.deposits, 'commission', r.commission))
      FROM public.admin_service_revenue(p_from, p_to) r), '[]'::jsonb),
    'commission_total', coalesce((SELECT sum(r.commission) FROM public.admin_service_revenue(p_from, p_to) r), 0),
    'orders_delivered', (SELECT count(*) FROM public.orders
        WHERE status = 'delivered' AND coalesce(delivered_at, updated_at)::date BETWEEN p_from AND p_to),
    'sales_total', coalesce((SELECT sum(total) FROM public.orders
        WHERE status = 'delivered' AND coalesce(delivered_at, updated_at)::date BETWEEN p_from AND p_to), 0),
    'fees_total', coalesce((SELECT sum(platform_fee) FROM public.orders
        WHERE status = 'delivered' AND fulfillment <> 'service'
          AND coalesce(delivered_at, updated_at)::date BETWEEN p_from AND p_to), 0),
    'shipping_credits_total', coalesce((SELECT sum(shipping_credit) FROM public.orders
        WHERE status = 'delivered' AND coalesce(delivered_at, updated_at)::date BETWEEN p_from AND p_to), 0)
  );
END $$;

-- =========================================================================================
-- 10. Ajustes de la plataforma y catalogos
-- =========================================================================================
CREATE OR REPLACE FUNCTION public.app_admin_settings()
  RETURNS TABLE (key text, value numeric, description text, updated_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY SELECT s.key::text, s.value::numeric, s.description::text, s.updated_at
  FROM public.platform_settings s ORDER BY s.key;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_setting(p_key text, p_value numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  old_value numeric;
BEGIN
  PERFORM public.assert_admin();
  SELECT value INTO old_value FROM public.platform_settings WHERE key = p_key;
  PERFORM public.admin_set_setting(p_key, p_value);
  PERFORM public.admin_log('setting', 'setting', p_key, jsonb_build_object('from', old_value, 'to', p_value));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_save_group(p_id text, p_title text, p_position integer, p_active boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  INSERT INTO public.business_category_groups (id, title, position, active)
  VALUES (p_id, btrim(p_title), coalesce(p_position, 0), coalesce(p_active, true))
  ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, position = EXCLUDED.position, active = EXCLUDED.active;
  PERFORM public.admin_log('catalog_group', 'catalog', p_id, jsonb_build_object('title', p_title, 'active', p_active));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_save_category(
  p_id text, p_label text, p_group_id text, p_position integer, p_active boolean,
  p_modes text[], p_places text[]
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  INSERT INTO public.business_categories (id, label, group_id, position, active, default_fulfillment_modes, default_service_places)
  VALUES (p_id, btrim(p_label), p_group_id, coalesce(p_position, 0), coalesce(p_active, true), p_modes, p_places)
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, group_id = EXCLUDED.group_id, position = EXCLUDED.position,
    active = EXCLUDED.active, default_fulfillment_modes = EXCLUDED.default_fulfillment_modes,
    default_service_places = EXCLUDED.default_service_places;
  PERFORM public.admin_log('catalog_category', 'catalog', p_id, jsonb_build_object('label', p_label, 'active', p_active));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_save_vehicle(
  p_id text, p_label text, p_description text, p_icon text, p_rank integer,
  p_requires_plate boolean, p_allows_freight boolean, p_active boolean
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  INSERT INTO public.vehicle_types (id, label, description, icon, rank, requires_plate, allows_freight, active)
  VALUES (p_id, btrim(p_label), coalesce(btrim(p_description), ''), coalesce(nullif(btrim(p_icon), ''), 'car-outline'),
          p_rank, coalesce(p_requires_plate, true), coalesce(p_allows_freight, false), coalesce(p_active, true))
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, description = EXCLUDED.description, icon = EXCLUDED.icon,
    rank = EXCLUDED.rank, requires_plate = EXCLUDED.requires_plate, allows_freight = EXCLUDED.allows_freight,
    active = EXCLUDED.active;
  PERFORM public.admin_log('catalog_vehicle', 'catalog', p_id, jsonb_build_object('label', p_label, 'active', p_active));
END $$;

-- =========================================================================================
-- 11. Permisos: solo usuarios autenticados; cada funcion revalida is_admin().
-- =========================================================================================
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'app\_admin\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
