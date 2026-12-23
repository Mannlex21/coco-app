-- 1) Recorrido guardado al entregar: el muestreo de la migración 17800 usaba `rn % paso = 1`, que con paso 1 (hasta 300
--    puntos) nunca se cumple y dejaba solo el último punto, así que el historial no mostraba el camino real.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.orders_route_snapshot()'::regprocedure);
  fixed text;
BEGIN
  fixed := replace(src, 'c.rn % greatest(1, ceil(c.n / 300.0)::int) = 1', '(c.rn - 1) % greatest(1, ceil(c.n / 300.0)::int) = 0');
  IF fixed = src THEN
    RAISE EXCEPTION 'No se pudo ajustar orders_route_snapshot';
  END IF;
  EXECUTE fixed;
END $do$;

-- Pedidos ya entregados: se rehace el camino con los puntos que aún existen (se borran a los 30 días).
-- Sin triggers: el de la copia la protege de cualquier cambio que no sea la entrega.
ALTER TABLE public.orders DISABLE TRIGGER USER;
UPDATE public.orders o
SET route_snapshot = jsonb_set(o.route_snapshot, '{trail}', t.trail)
FROM (
  SELECT c.order_id, jsonb_agg(jsonb_build_array(c.lng, c.lat) ORDER BY c.created_at) AS trail
  FROM (
    SELECT k.order_id, k.lat, k.lng, k.created_at,
           row_number() OVER (PARTITION BY k.order_id ORDER BY k.created_at) AS rn,
           count(*) OVER (PARTITION BY k.order_id) AS n
    FROM public.order_location_crumbs k
    JOIN public.orders x ON x.id = k.order_id
    WHERE x.route_snapshot IS NOT NULL AND k.created_at >= coalesce(x.assigned_at, '-infinity')
      AND k.created_at <= coalesce(x.delivered_at, 'infinity')
  ) c
  WHERE (c.rn - 1) % greatest(1, ceil(c.n / 300.0)::int) = 0 OR c.rn = c.n
  GROUP BY c.order_id
) t
WHERE o.id = t.order_id;
ALTER TABLE public.orders ENABLE TRIGGER USER;

-- 2) Zona por defecto del repartidor. Solo se agregaba al CREAR una dirección siendo ya repartidor: quien ya la tenía
--    (p. ej. de la app de cliente) o la corregía después se quedaba sin zonas. El negocio ya la recibe siempre.
CREATE OR REPLACE FUNCTION public.ensure_driver_home_coverage(p_driver uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  INSERT INTO public.driver_coverage (driver_id, municipality_key)
  SELECT a.user_id, a.municipality_key FROM public.user_addresses a
  WHERE a.user_id = p_driver AND a.is_default AND a.municipality_key IS NOT NULL
    AND public.has_role(p_driver, 'driver')
    AND NOT EXISTS (SELECT 1 FROM public.driver_coverage c WHERE c.driver_id = p_driver)
  LIMIT 1
  ON CONFLICT DO NOTHING
$$;
REVOKE ALL ON FUNCTION public.ensure_driver_home_coverage(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.user_addresses_driver_coverage() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.ensure_driver_home_coverage(NEW.user_id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS user_addresses_driver_coverage ON public.user_addresses;
CREATE TRIGGER user_addresses_driver_coverage AFTER INSERT OR UPDATE OF is_default, address_parts ON public.user_addresses
  FOR EACH ROW EXECUTE FUNCTION public.user_addresses_driver_coverage();

CREATE OR REPLACE FUNCTION public.user_roles_driver_coverage() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.role = 'driver' THEN
    PERFORM public.ensure_driver_home_coverage(NEW.user_id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.user_roles_driver_coverage() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS user_roles_driver_coverage ON public.user_roles;
CREATE TRIGGER user_roles_driver_coverage AFTER INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.user_roles_driver_coverage();

SELECT public.ensure_driver_home_coverage(r.user_id) FROM public.user_roles r WHERE r.role = 'driver';

-- 3) Un cliente intenta pedir a una pareja de zonas sin tarifa: se avisa al admin, que decide si le pone precio.
--    Como mucho un aviso por pareja cada 24 h.
CREATE TABLE IF NOT EXISTS public.zone_fee_requests (
  municipality_a text NOT NULL,
  municipality_b text NOT NULL,
  notified_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (municipality_a, municipality_b)
);
-- Sin políticas: solo la usa report_unpriced_zone.
ALTER TABLE public.zone_fee_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zone_fee_requests FROM anon, authenticated;

-- true: falta la tarifa de Coco (el admin está avisado). false: no depende de Coco (tarifa propia, zona no atendida…).
CREATE OR REPLACE FUNCTION public.report_unpriced_zone(p_business uuid, p_address_id uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  dest text;
  biz record;
BEGIN
  SELECT a.municipality_key INTO dest FROM public.user_addresses a WHERE a.id = p_address_id AND a.user_id = auth.uid();
  SELECT b.name, b.municipality_key, b.own_delivery_pricing INTO biz FROM public.businesses b WHERE b.id = p_business;
  IF dest IS NULL OR biz.municipality_key IS NULL OR biz.own_delivery_pricing
     OR NOT public.business_serves(p_business, dest)
     OR EXISTS (SELECT 1 FROM public.municipality_fees f
                WHERE f.municipality_a = least(biz.municipality_key, dest)
                  AND f.municipality_b = greatest(biz.municipality_key, dest)) THEN
    RETURN false;
  END IF;
  INSERT INTO public.zone_fee_requests AS r (municipality_a, municipality_b)
  VALUES (least(biz.municipality_key, dest), greatest(biz.municipality_key, dest))
  ON CONFLICT (municipality_a, municipality_b) DO UPDATE SET notified_at = now()
    WHERE r.notified_at < now() - interval '24 hours';
  IF FOUND THEN
    PERFORM public.notify_admins('admin_zone_fee', 'Zona sin tarifa de envío',
      'Intentaron pedir a ' || biz.name || ' (' || public.zone_label(biz.municipality_key) || ') con entrega en '
        || public.zone_label(dest) || '. Decide si le pones tarifa.');
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.report_unpriced_zone(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_unpriced_zone(uuid, uuid) TO authenticated;

-- El aviso nuevo es de la app de admin y se puede apagar como los demás.
DO $do$
DECLARE
  fn regprocedure;
  src text;
  fixed text;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.notification_app(uuid, jsonb)', 'public.app_admin_set_notice(text, boolean)']::regprocedure[] LOOP
    src := pg_get_functiondef(fn);
    fixed := replace(src, '''admin_access'')', '''admin_access'', ''admin_zone_fee'')');
    IF fixed = src THEN
      RAISE EXCEPTION 'No se pudo ajustar %', fn;
    END IF;
    EXECUTE fixed;
  END LOOP;
END $do$;

NOTIFY pgrst, 'reload schema';
