-- 1) La app cliente avisa, al pedir un mandado, si no hay repartidor independiente en línea para esa ruta.
-- 2) Lo que lleva ganado cada repartidor independiente en el mes, para vigilar el umbral laboral.

CREATE OR REPLACE FUNCTION public.errand_driver_online(p_pickup text, p_delivery text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.available_independents() AS d(id)
    WHERE d.id IS DISTINCT FROM auth.uid()
      AND EXISTS (SELECT 1 FROM public.driver_coverage c WHERE c.driver_id = d.id AND c.municipality_key = p_pickup)
      AND EXISTS (SELECT 1 FROM public.driver_coverage c WHERE c.driver_id = d.id AND c.municipality_key = p_delivery))
$$;
REVOKE ALL ON FUNCTION public.errand_driver_online(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_driver_online(text, text) TO authenticated;

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('driver_earnings_alert', 9000, 'Te avisa cuando un repartidor independiente gana esto en el mes (0 = sin aviso)',
   'Alerta de ganancia mensual del repartidor', 'money', 0, 100000)
ON CONFLICT (key) DO NOTHING;

-- Misma cuenta que driver_stats: en mandados la tarifa, en pedidos la parte del repartidor.
CREATE OR REPLACE VIEW public.driver_month_earnings WITH (security_invoker = true) AS
  SELECT o.driver_id, count(*)::int AS deliveries,
         coalesce(sum(CASE WHEN o.kind = 'errand' THEN o.delivery_cost ELSE o.driver_fee END), 0)::numeric AS earned
  FROM public.orders o
  WHERE o.status = 'delivered' AND o.driver_type = 'independent' AND o.driver_id IS NOT NULL
    -- Las que el sistema cierra solo a las 24 h no traen delivered_at.
    AND coalesce(o.delivered_at, o.auto_closed_at) >= date_trunc('month', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City'
  GROUP BY o.driver_id;
REVOKE ALL ON public.driver_month_earnings FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_driver_earnings()
  RETURNS TABLE (driver_id uuid, name text, phone text, deliveries integer, earned numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT e.driver_id, u.name::text, u.phone::text, e.deliveries, e.earned
  FROM public.driver_month_earnings e JOIN public.users u ON u.id = e.driver_id
  ORDER BY e.earned DESC, u.name;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_driver_earnings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_driver_earnings() TO authenticated;

-- Un solo aviso: con la entrega que cruza el monto.
CREATE OR REPLACE FUNCTION public.orders_driver_earnings_alert() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  alert numeric := public.platform_setting('driver_earnings_alert');
  total numeric;
  added numeric := coalesce(CASE WHEN NEW.kind = 'errand' THEN NEW.delivery_cost ELSE NEW.driver_fee END, 0);
BEGIN
  IF coalesce(alert, 0) <= 0 THEN
    RETURN NULL;
  END IF;
  SELECT e.earned INTO total FROM public.driver_month_earnings e WHERE e.driver_id = NEW.driver_id;
  IF total >= alert AND total - added < alert THEN
    PERFORM public.notify_admins('admin_report', 'Repartidor con ganancia alta',
      (SELECT u.name FROM public.users u WHERE u.id = NEW.driver_id) || ' lleva $' || to_char(total, 'FM999999990.00') || ' este mes.');
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.orders_driver_earnings_alert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_zz_driver_earnings_alert ON public.orders;
CREATE TRIGGER orders_zz_driver_earnings_alert AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM NEW.status
                     AND NEW.driver_type = 'independent' AND NEW.driver_id IS NOT NULL)
  EXECUTE FUNCTION public.orders_driver_earnings_alert();

NOTIFY pgrst, 'reload schema';
