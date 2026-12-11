-- Una misma cuenta puede tener varios roles (cliente, negocio, repartidor). El listado de usuarios del admin mostraba
-- solo el rol principal (users.role): ahora devuelve TODOS los roles y, si es repartidor, el estado de su aprobación.
DROP FUNCTION IF EXISTS public.app_admin_users(text, text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.app_admin_users(
  p_search text DEFAULT NULL, p_role text DEFAULT NULL, p_status text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, name text, email text, phone text, role text, status text, avatar_url text, created_at timestamptz,
  is_online boolean, orders_count integer, roles text[], driver_approval text
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT u.id, u.name::text, u.email::text, u.phone::text, u.role::text,
         (CASE WHEN coalesce(u.status, 'active') = 'suspended' THEN 'suspended'
               WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = 'suspended') THEN 'partial'
               ELSE 'active' END)::text,
         u.avatar_url::text, u.created_at,
         coalesce(a.is_online, false),
         (SELECT count(*) FROM public.orders o
           WHERE (public.account_has_role(u.id, 'driver') AND o.driver_id = u.id AND o.status = 'delivered')
              OR (public.account_has_role(u.id, 'client') AND o.client_id = u.id))::integer,
         (CASE WHEN u.role = 'admin' THEN ARRAY['admin']::text[] ELSE ARRAY[]::text[] END)
           || coalesce(ARRAY(SELECT r.role FROM public.user_roles r WHERE r.user_id = u.id ORDER BY r.created_at), ARRAY[]::text[]),
         (SELECT r.approval FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'driver')::text
  FROM public.users u LEFT JOIN public.driver_availability a ON a.driver_id = u.id
  WHERE (p_role IS NULL OR u.role = p_role OR public.account_has_role(u.id, p_role))
    AND (p_status IS NULL OR coalesce(u.status, 'active') = p_status
         OR (p_status = 'suspended' AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = 'suspended')))
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR u.name ILIKE '%' || btrim(p_search) || '%'
         OR u.email ILIKE '%' || btrim(p_search) || '%'
         OR u.phone ILIKE '%' || btrim(p_search) || '%')
  ORDER BY u.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_users(text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_users(text, text, text, integer, integer) TO authenticated;

-- Roles de una cuenta con su estado y, para repartidor, la aprobación.
DROP FUNCTION IF EXISTS public.app_admin_user_roles(uuid);
CREATE OR REPLACE FUNCTION public.app_admin_user_roles(p_id uuid) RETURNS TABLE (role text, status text, approval text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.role, r.status, CASE WHEN r.role = 'driver' THEN r.approval ELSE NULL END
  FROM public.user_roles r WHERE r.user_id = p_id ORDER BY r.created_at;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_user_roles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_user_roles(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
