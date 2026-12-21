-- Mapa y estadísticas del repartidor:
--  * El repartidor comparte su ubicación (y el cliente y el negocio lo ven) desde que acepta un pedido a domicilio, no solo
--    en camino; y, si el pedido fue en efectivo y es de un repartidor independiente, hasta que entrega el dinero al negocio
--    (la tercera parada: regresar el efectivo). Los mandados siguen igual: al iniciarlos.
--  * Los pedidos de negocio guardan el punto del negocio como lugar de recogida (pickup_location): cliente, negocio y
--    repartidor dibujan la misma ruta sin depender de poder ver al negocio en su directorio.
--  * driver_stats: «semana» pasa a ser los últimos 7 días (con la semana de calendario el lunes mostraba solo el día) y
--    una entrega sin hora de entrega cuenta con su última actualización.
CREATE OR REPLACE FUNCTION public.order_tracking_live(o public.orders) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT o.fulfillment = 'delivery' AND (
    CASE WHEN o.kind = 'errand'
      THEN o.status = 'in_transit' OR (o.status = 'assigned' AND o.started_at IS NOT NULL)
      ELSE o.status IN ('assigned', 'in_transit')
        OR (o.status = 'delivered' AND o.payment_method = 'cash' AND o.driver_type = 'independent'
            AND o.payment_status = 'paid' AND o.cash_handed_at IS NULL AND o.cash_confirmed_at IS NULL)
    END)
$$;

DROP POLICY IF EXISTS driver_current_location_read ON public.driver_current_location;
CREATE POLICY driver_current_location_read ON public.driver_current_location FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR (
      updated_at > now() - interval '5 minutes'
      AND (SELECT s.value FROM public.platform_settings s WHERE s.key = 'map_enabled') > 0
      AND EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.driver_id = driver_current_location.driver_id AND public.order_tracking_live(o))
    )
  );

CREATE OR REPLACE FUNCTION public.driver_report_location(p_lat double precision, p_lng double precision) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión';
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL OR NOT (p_lat BETWEEN -90 AND 90) OR NOT (p_lng BETWEEN -180 AND 180) THEN
    RAISE EXCEPTION 'Ubicación no válida';
  END IF;
  IF public.platform_setting('map_enabled') = 0 OR NOT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.driver_id = me AND public.order_tracking_live(o)
  ) THEN
    RETURN false;
  END IF;
  INSERT INTO public.driver_current_location AS l (driver_id, lat, lng) VALUES (me, p_lat, p_lng)
  ON CONFLICT (driver_id) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, updated_at = now()
    -- Freno: como mucho un punto cada 2 segundos.
    WHERE l.updated_at <= now() - interval '2 seconds';
  IF FOUND THEN
    INSERT INTO public.order_location_crumbs (order_id, lat, lng)
    SELECT o.id, p_lat, p_lng FROM public.orders o
    WHERE o.driver_id = me AND public.order_tracking_live(o);
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.driver_report_location(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_report_location(double precision, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_stats() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH t AS (SELECT now() AT TIME ZONE 'America/Mexico_City' AS n),
  d AS (
    SELECT CASE WHEN o.kind = 'errand' THEN o.delivery_cost ELSE o.driver_fee END AS earned, o.driver_type,
           coalesce(o.delivered_at, o.updated_at) AT TIME ZONE 'America/Mexico_City' AS at
    FROM public.orders o
    WHERE o.driver_id = auth.uid() AND o.status = 'delivered'
  ),
  p AS (
    SELECT 'today' AS k, date_trunc('day', n) AS s FROM t
    UNION ALL SELECT 'week', date_trunc('day', n) - interval '6 days' FROM t
    UNION ALL SELECT 'month', date_trunc('month', n) FROM t
  )
  SELECT jsonb_object_agg(p.k, jsonb_build_object(
    'deliveries', (SELECT count(*) FROM d WHERE d.at >= p.s),
    'independent_earnings',
      (SELECT coalesce(sum(d.earned), 0) FROM d WHERE d.at >= p.s AND d.driver_type = 'independent')
  ))
  FROM p
$$;

CREATE OR REPLACE FUNCTION public.orders_set_pickup_location() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.business_id IS NOT NULL AND NOT public.geo_valid(NEW.pickup_location) THEN
    NEW.pickup_location := (SELECT b.location FROM public.businesses b WHERE b.id = NEW.business_id AND public.geo_valid(b.location));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_pickup_location() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_set_pickup_location ON public.orders;
CREATE TRIGGER orders_set_pickup_location BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_set_pickup_location();

NOTIFY pgrst, 'reload schema';
