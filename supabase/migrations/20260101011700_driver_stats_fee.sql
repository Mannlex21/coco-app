-- «Tus entregas» (driver_stats) sumaba delivery_cost, lo que paga el cliente: no contaba el extra que el negocio ofrece al
-- anunciar la entrega ni lo que gana el repartidor cuando el envio es gratis para el cliente. Lo que se queda un
-- independiente es driver_fee (incluye el extra y la contraoferta aceptada); en un mandado, la tarifa acordada.
CREATE OR REPLACE FUNCTION public.driver_stats() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH t AS (SELECT now() AT TIME ZONE 'America/Mexico_City' AS n),
  d AS (
    SELECT CASE WHEN o.kind = 'errand' THEN o.delivery_cost ELSE o.driver_fee END AS earned, o.driver_type,
           o.delivered_at AT TIME ZONE 'America/Mexico_City' AS at
    FROM public.orders o
    WHERE o.driver_id = auth.uid() AND o.status = 'delivered' AND o.delivered_at IS NOT NULL
  ),
  p AS (
    SELECT 'today' AS k, date_trunc('day', n) AS s FROM t
    UNION ALL SELECT 'week', date_trunc('week', n) FROM t
    UNION ALL SELECT 'month', date_trunc('month', n) FROM t
  )
  SELECT jsonb_object_agg(p.k, jsonb_build_object(
    'deliveries', (SELECT count(*) FROM d WHERE d.at >= p.s),
    'independent_earnings',
      (SELECT coalesce(sum(d.earned), 0) FROM d WHERE d.at >= p.s AND d.driver_type = 'independent')
  ))
  FROM p
$$;
REVOKE ALL ON FUNCTION public.driver_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_stats() TO authenticated;
