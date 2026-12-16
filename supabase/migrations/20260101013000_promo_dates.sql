-- Promociones con fecha de inicio y fin, y cierre opcional de los meses gratis para cuentas nuevas.
-- welcome_until NULL = indefinido. No cambia lo que ya tienen las cuentas aprobadas antes de esa fecha.

ALTER TABLE public.fee_config ADD COLUMN IF NOT EXISTS welcome_until date;

CREATE OR REPLACE FUNCTION public.fee_offers(p_business uuid, p_driver uuid)
  RETURNS TABLE (percent integer, ends_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH launch AS (
    SELECT (launch_date::timestamp AT TIME ZONE 'America/Mexico_City') AS at,
           ((welcome_until + 1)::timestamp AT TIME ZONE 'America/Mexico_City') AS welcome_limit
    FROM public.fee_config
  ), approved AS (
    SELECT CASE WHEN p_business IS NOT NULL
      THEN (SELECT b.approved_at FROM public.businesses b WHERE b.id = p_business)
      ELSE (SELECT r.approved_at FROM public.user_roles r WHERE r.user_id = p_driver AND r.role = 'driver')
    END AS at
  ), welcome AS (
    SELECT CASE
      WHEN l.at IS NULL THEN NULL
      WHEN now() < l.at THEN l.at
      WHEN l.welcome_limit IS NOT NULL AND coalesce(a.at, now()) >= l.welcome_limit THEN l.at
      ELSE greatest(l.at, coalesce(a.at, now())) + make_interval(months => public.platform_setting('launch_free_months')::int)
    END AS until, l.at AS launch_at
    FROM launch l, approved a
  )
  SELECT o.percent, o.ends_at FROM (
    SELECT 100 AS percent, w.until AS ends_at FROM welcome w WHERE w.launch_at IS NULL OR now() < w.until
    UNION ALL
    SELECT p.percent, p.ends_at FROM public.fee_promotions p
    WHERE now() >= p.starts_at AND now() < p.ends_at
      AND CASE WHEN p_business IS NOT NULL
        THEN p.audience IN ('business', 'all') AND (p.business_id IS NULL OR p.business_id = p_business)
        ELSE p.audience IN ('driver', 'all') AND (p.driver_id IS NULL OR p.driver_id = p_driver)
      END
  ) o
  ORDER BY o.percent DESC, o.ends_at DESC NULLS FIRST
$$;
REVOKE ALL ON FUNCTION public.fee_offers(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_welcome_until() RETURNS date
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT welcome_until FROM public.fee_config);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_welcome_until(p_date date) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.fee_config SET welcome_until = p_date WHERE id;
  PERFORM public.admin_log('welcome_until', 'setting', 'welcome_until', jsonb_build_object('to', p_date));
END $$;

-- Antes pedia dias a partir de ahora; ahora fecha de inicio y de fin, ambas inclusive.
DROP FUNCTION IF EXISTS public.app_admin_create_promotion(text, integer, integer, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.app_admin_create_promotion(
  p_audience text, p_percent integer, p_starts date, p_ends date,
  p_business_id uuid DEFAULT NULL, p_driver_id uuid DEFAULT NULL, p_note text DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pid uuid;
  today date := (now() AT TIME ZONE 'America/Mexico_City')::date;
BEGIN
  PERFORM public.assert_admin();
  IF p_percent IS NULL OR p_percent NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'El descuento debe estar entre 1 y 100';
  END IF;
  IF p_starts IS NULL OR p_ends IS NULL OR p_starts < today THEN
    RAISE EXCEPTION 'La promoción debe empezar hoy o después';
  END IF;
  IF p_ends < p_starts OR p_ends - p_starts > 365 THEN
    RAISE EXCEPTION 'La fecha final debe ser igual o posterior a la de inicio (máximo un año)';
  END IF;
  INSERT INTO public.fee_promotions (audience, business_id, driver_id, percent, starts_at, ends_at, note)
  VALUES (p_audience, p_business_id, p_driver_id, p_percent,
          p_starts::timestamp AT TIME ZONE 'America/Mexico_City',
          ((p_ends + 1)::timestamp AT TIME ZONE 'America/Mexico_City') - interval '1 second',
          nullif(left(btrim(coalesce(p_note, '')), 200), ''))
  RETURNING id INTO pid;
  PERFORM public.admin_log('promotion_created', 'promotion', pid::text,
    jsonb_build_object('audience', p_audience, 'percent', p_percent, 'starts', p_starts, 'ends', p_ends,
                       'business', p_business_id, 'driver', p_driver_id));
  RETURN pid;
END $$;

REVOKE ALL ON FUNCTION public.app_admin_welcome_until() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_welcome_until() TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_set_welcome_until(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_welcome_until(date) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_create_promotion(text, integer, date, date, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_create_promotion(text, integer, date, date, uuid, uuid, text) TO authenticated;
