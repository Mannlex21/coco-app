-- Zona horaria por negocio: los horarios de sus repartidores se leen con la zona del negocio.
-- Mexico tiene varias zonas (Nayarit, Sinaloa y BCS usan Mazatlan; Sonora no cambia de hora...).
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Mexico_City',
  ADD CONSTRAINT businesses_timezone_check CHECK (timezone IN (
    'America/Mexico_City', 'America/Mazatlan', 'America/Hermosillo',
    'America/Tijuana', 'America/Cancun'
  ));

CREATE OR REPLACE FUNCTION public.is_on_shift(p_schedule jsonb, p_timezone text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = ''
  AS $$
  WITH n AS (SELECT now() AT TIME ZONE p_timezone AS t),
  x AS (
    SELECT extract(dow FROM t)::int AS dow,
           (extract(dow FROM t)::int + 6) % 7 AS prev,
           t::time AS tm,
           (p_schedule->>'start')::time AS s,
           (p_schedule->>'end')::time AS e
    FROM n
  )
  SELECT p_schedule IS NULL OR (
    SELECT CASE WHEN s < e
      THEN p_schedule->'days' @> to_jsonb(dow) AND tm >= s AND tm < e
      ELSE (p_schedule->'days' @> to_jsonb(dow) AND tm >= s)
        OR (p_schedule->'days' @> to_jsonb(prev) AND tm < e)
    END FROM x)
$$;

CREATE OR REPLACE FUNCTION public.driver_on_shift(p_driver_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_drivers bd
    JOIN public.businesses b ON b.id = bd.business_id
    WHERE bd.driver_id = p_driver_id AND bd.status = 'active' AND NOT bd.paused
      AND public.is_on_shift(bd.schedule, b.timezone)
  )
$$;

CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  JOIN public.businesses b ON b.id = bd.business_id
  JOIN public.driver_availability a ON a.driver_id = bd.driver_id AND a.is_online
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
    AND NOT bd.paused AND public.is_on_shift(bd.schedule, b.timezone)
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

DROP FUNCTION public.is_on_shift(jsonb);
DROP FUNCTION public.app_timezone();

NOTIFY pgrst, 'reload schema';
