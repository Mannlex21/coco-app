-- El resumen del admin cuenta tambien los reportes de inasistencia de clientes (client_reports) abiertos.
CREATE OR REPLACE FUNCTION public.app_admin_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

  today date := (now() AT TIME ZONE 'America/Mexico_City')::date;

BEGIN

  PERFORM public.assert_admin();

  RETURN jsonb_build_object(

    'businesses_active',    (SELECT count(*) FROM public.businesses WHERE status = 'active'),

    'businesses_pending',   (SELECT count(*) FROM public.businesses WHERE status = 'pending_approval'),

    'businesses_suspended', (SELECT count(*) FROM public.businesses WHERE status = 'suspended'),

    'clients',              (SELECT count(*) FROM public.user_roles WHERE role = 'client'),

    'owners',               (SELECT count(*) FROM public.user_roles WHERE role = 'business'),

    'drivers',              (SELECT count(*) FROM public.user_roles WHERE role = 'driver'),

    'drivers_online',       (SELECT count(*) FROM public.driver_availability WHERE is_online),

    'users_suspended',      (SELECT count(*) FROM public.users u WHERE u.status = 'suspended' OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.status = 'suspended')),

    'reports_open',         (SELECT count(*) FROM public.service_reports WHERE status = 'open'),
    'client_reports_open',  (SELECT count(*) FROM public.client_reports WHERE status = 'open'),

    'orders_today',         (SELECT count(*) FROM public.orders WHERE (created_at AT TIME ZONE 'America/Mexico_City')::date = today),

    'orders_active',        (SELECT count(*) FROM public.orders WHERE status IN ('pending', 'accepted', 'assigned', 'in_transit')),

    'orders_7d',            (SELECT count(*) FROM public.orders WHERE created_at >= now() - interval '7 days'),

    'delivered_7d',         (SELECT count(*) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'gmv_7d',               (SELECT coalesce(sum(total), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'fees_7d',              (SELECT coalesce(sum(platform_fee), 0) FROM public.orders WHERE status = 'delivered' AND coalesce(delivered_at, updated_at) >= now() - interval '7 days'),

    'debt_total',           (SELECT coalesce(sum("weeklyDebt"), 0) FROM public.businesses),

    'businesses_in_debt',   (SELECT count(*) FROM public.businesses WHERE coalesce("weeklyDebt", 0) > 0)

  );

END $function$;
