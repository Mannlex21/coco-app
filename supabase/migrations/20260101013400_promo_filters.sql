-- Sin fecha de apertura (o pausada) se cobra todo. Promociones a un grupo elegido por filtro.

ALTER TABLE public.fee_config ADD COLUMN IF NOT EXISTS launch_paused boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.fee_offers(p_business uuid, p_driver uuid)
  RETURNS TABLE (percent integer, ends_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH launch AS (
    SELECT (CASE WHEN NOT launch_paused THEN launch_date END::timestamp AT TIME ZONE 'America/Mexico_City') AS at,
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
    END AS until
    FROM launch l, approved a
  )
  SELECT o.percent, o.ends_at FROM (
    SELECT 100 AS percent, w.until AS ends_at FROM welcome w WHERE now() < w.until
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

CREATE OR REPLACE FUNCTION public.app_admin_launch_paused() RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT launch_paused FROM public.fee_config);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_launch_paused(p_paused boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.fee_config SET launch_paused = coalesce(p_paused, false) WHERE id;
  PERFORM public.admin_log('launch_paused', 'setting', 'launch_paused', jsonb_build_object('to', p_paused));
END $$;

-- Una promocion por filtro guarda una fila por destinatario (lista fija) y comparten batch_id.
ALTER TABLE public.fee_promotions
  ADD COLUMN IF NOT EXISTS batch_id uuid,
  ADD COLUMN IF NOT EXISTS filter_label text CHECK (filter_label IS NULL OR char_length(filter_label) <= 80);

-- Quien cumple el filtro hoy. p_value: minimo de resenas, cuantos, o dias, segun el filtro.
CREATE OR REPLACE FUNCTION public.promo_targets(p_audience text, p_filter text, p_value integer)
  RETURNS TABLE (business_id uuid, driver_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH biz AS (
    SELECT b.id, b.approved_at,
      (SELECT count(*) FROM public.orders o WHERE o.business_id = b.id AND o.status = 'delivered'
         AND o.delivered_at >= now() - make_interval(days => CASE WHEN p_filter = 'inactive' THEN p_value ELSE 30 END)) AS recent,
      (SELECT count(r.business_rating) FROM public.order_reviews r WHERE r.business_id = b.id) AS reviews,
      (SELECT avg(r.business_rating) FROM public.order_reviews r WHERE r.business_id = b.id) AS stars
    FROM public.businesses b
    WHERE b.approved_at IS NOT NULL AND b.status = 'active' AND p_audience IN ('business', 'all')
  ), drv AS (
    SELECT u.user_id AS id, u.approved_at,
      (SELECT count(*) FROM public.orders o WHERE o.driver_id = u.user_id AND o.status = 'delivered'
         AND o.delivered_at >= now() - make_interval(days => CASE WHEN p_filter = 'inactive' THEN p_value ELSE 30 END)) AS recent,
      (SELECT count(r.driver_rating) FROM public.order_reviews r WHERE r.driver_id = u.user_id) AS reviews,
      (SELECT avg(r.driver_rating) FROM public.order_reviews r WHERE r.driver_id = u.user_id) AS stars
    FROM public.user_roles u
    WHERE u.role = 'driver' AND u.approval = 'approved' AND u.status = 'active' AND p_audience IN ('driver', 'all')
  ), people AS (
    SELECT true AS is_business, biz.* FROM biz
    UNION ALL
    SELECT false, drv.* FROM drv
  ), ranked AS (
    SELECT p.*, row_number() OVER (PARTITION BY p.is_business ORDER BY p.recent DESC, p.id) AS place FROM people p
  )
  SELECT CASE WHEN r.is_business THEN r.id END, CASE WHEN NOT r.is_business THEN r.id END
  FROM ranked r
  WHERE CASE p_filter
    WHEN 'top_rated' THEN r.reviews >= p_value AND r.stars >= 4.5
    WHEN 'most_active' THEN r.recent > 0 AND r.place <= p_value
    WHEN 'new' THEN r.approved_at >= now() - make_interval(days => p_value)
    WHEN 'inactive' THEN r.recent = 0 AND r.approved_at < now() - make_interval(days => p_value)
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.promo_targets(text, text, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_promo_count(p_audience text, p_filter text, p_value integer) RETURNS integer
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_value IS NULL OR p_value NOT BETWEEN 1 AND 365 THEN
    RETURN 0;
  END IF;
  RETURN (SELECT count(*) FROM public.promo_targets(p_audience, p_filter, p_value));
END $$;

DROP FUNCTION IF EXISTS public.app_admin_create_promotion(text, integer, date, date, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.app_admin_create_promotion(
  p_audience text, p_percent integer, p_starts date, p_ends date,
  p_business_id uuid DEFAULT NULL, p_driver_id uuid DEFAULT NULL, p_note text DEFAULT NULL,
  p_filter text DEFAULT 'all', p_value integer DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pid uuid;
  n integer := 1;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  v_start timestamptz := p_starts::timestamp AT TIME ZONE 'America/Mexico_City';
  v_end timestamptz := ((p_ends + 1)::timestamp AT TIME ZONE 'America/Mexico_City') - interval '1 second';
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
  IF coalesce(p_filter, 'all') = 'all' THEN
    -- Todos (o uno solo): una fila que tambien cubre a quien se registre despues.
    INSERT INTO public.fee_promotions (audience, business_id, driver_id, percent, starts_at, ends_at, note)
    VALUES (p_audience, p_business_id, p_driver_id, p_percent, v_start, v_end, v_note)
    RETURNING id INTO pid;
  ELSE
    IF p_filter NOT IN ('top_rated', 'most_active', 'new', 'inactive') OR p_value IS NULL OR p_value NOT BETWEEN 1 AND 365
       OR p_business_id IS NOT NULL OR p_driver_id IS NOT NULL THEN
      RAISE EXCEPTION 'Filtro no válido';
    END IF;
    pid := gen_random_uuid();
    INSERT INTO public.fee_promotions (audience, business_id, driver_id, percent, starts_at, ends_at, note, batch_id, filter_label)
    SELECT CASE WHEN t.business_id IS NULL THEN 'driver' ELSE 'business' END, t.business_id, t.driver_id,
           p_percent, v_start, v_end, v_note, pid,
           CASE p_filter
             WHEN 'top_rated' THEN format('Mejor calificados (%s+ reseñas)', p_value)
             WHEN 'most_active' THEN format('Los %s más activos', p_value)
             WHEN 'new' THEN format('Nuevos (%s días)', p_value)
             ELSE format('Inactivos (%s días)', p_value)
           END
    FROM public.promo_targets(p_audience, p_filter, p_value) t;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN
      RAISE EXCEPTION 'Nadie cumple ese filtro hoy';
    END IF;
  END IF;
  PERFORM public.admin_log('promotion_created', 'promotion', pid::text,
    jsonb_build_object('audience', p_audience, 'percent', p_percent, 'starts', p_starts, 'ends', p_ends,
                       'business', p_business_id, 'driver', p_driver_id, 'filter', p_filter, 'targets', n));
  RETURN pid;
END $$;

DROP FUNCTION IF EXISTS public.app_admin_promotions();
CREATE FUNCTION public.app_admin_promotions()
  RETURNS TABLE (id uuid, audience text, business_id uuid, driver_id uuid, target_name text,
                 percent integer, starts_at timestamptz, ends_at timestamptz, note text, filter_label text, targets integer)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT coalesce(p.batch_id, p.id),
         CASE WHEN min(p.audience) = max(p.audience) THEN min(p.audience) ELSE 'all' END,
         CASE WHEN count(*) = 1 THEN (array_agg(p.business_id))[1] END,
         CASE WHEN count(*) = 1 THEN (array_agg(p.driver_id))[1] END,
         CASE WHEN count(*) = 1 THEN min(coalesce(b.name, u.name, u.email))::text END,
         p.percent, p.starts_at, p.ends_at, p.note, p.filter_label, count(*)::integer
  FROM public.fee_promotions p
  LEFT JOIN public.businesses b ON b.id = p.business_id
  LEFT JOIN public.users u ON u.id = p.driver_id
  WHERE p.ends_at > now()
  GROUP BY coalesce(p.batch_id, p.id), p.percent, p.starts_at, p.ends_at, p.note, p.filter_label
  ORDER BY p.starts_at DESC
  LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_end_promotion(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  DELETE FROM public.fee_promotions WHERE coalesce(batch_id, id) = p_id AND starts_at >= now();
  UPDATE public.fee_promotions SET ends_at = now() WHERE coalesce(batch_id, id) = p_id AND ends_at > now() AND starts_at < now();
  PERFORM public.admin_log('promotion_ended', 'promotion', p_id::text);
END $$;

REVOKE ALL ON FUNCTION public.app_admin_launch_paused() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_launch_paused() TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_set_launch_paused(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_launch_paused(boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_promo_count(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_promo_count(text, text, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_create_promotion(text, integer, date, date, uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_create_promotion(text, integer, date, date, uuid, uuid, text, text, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_promotions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_promotions() TO authenticated;
