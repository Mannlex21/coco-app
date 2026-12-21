-- Mapa del mandado: el cliente ve al repartidor desde que inicia el mandado (va a la primera parada) hasta que entrega,
-- con todas las paradas y por dónde ha pasado. Antes solo había ubicación con el pedido «en camino» (última parada).
--  * errand_stops.location: el punto de cada parada (el cliente y el primer lugar salen del pedido; los lugares extra los marca el cliente).
--  * order_is_tracked: cuándo el repartidor comparte su ubicación (la usan la política de lectura, driver_report_location y el recorrido).
--  * errand_trip devuelve el punto de cada parada; errand_trail el recorrido ya hecho.

ALTER TABLE public.errand_stops ADD COLUMN IF NOT EXISTS location jsonb;

-- Mandados abiertos: el cliente sale de la entrega y el primer lugar del pedido (los extras no tenían punto).
UPDATE public.errand_stops s SET location = o.delivery_location
FROM public.orders o
WHERE o.id = s.order_id AND s.place = 'client' AND s.location IS NULL AND public.geo_valid(o.delivery_location);
UPDATE public.errand_stops s SET location = o.pickup_location
FROM public.orders o
WHERE o.id = s.order_id AND s.place = 'place' AND s.location IS NULL AND public.geo_valid(o.pickup_location)
  AND s.position = (SELECT min(x.position) FROM public.errand_stops x WHERE x.order_id = s.order_id AND x.place = 'place');

-- Entrega a domicilio en camino, o mandado ya iniciado (en cualquiera de sus paradas).
CREATE OR REPLACE FUNCTION public.order_is_tracked(p_kind text, p_status text, p_fulfillment text, p_started timestamptz) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT p_fulfillment = 'delivery'
    AND (p_status = 'in_transit' OR (p_kind = 'errand' AND p_status = 'assigned' AND p_started IS NOT NULL))
$$;

DROP POLICY IF EXISTS driver_current_location_read ON public.driver_current_location;
CREATE POLICY driver_current_location_read ON public.driver_current_location FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR (
      updated_at > now() - interval '5 minutes'
      AND (SELECT s.value FROM public.platform_settings s WHERE s.key = 'map_enabled') > 0
      AND EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.driver_id = driver_current_location.driver_id
                    AND public.order_is_tracked(o.kind::text, o.status::text, o.fulfillment::text, o.started_at))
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
    WHERE o.driver_id = me AND public.order_is_tracked(o.kind::text, o.status::text, o.fulfillment::text, o.started_at)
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
    WHERE o.driver_id = me AND public.order_is_tracked(o.kind::text, o.status::text, o.fulfillment::text, o.started_at);
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.driver_report_location(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_report_location(double precision, double precision) TO authenticated;

-- El punto de cada parada va con su dirección (el repartidor no lo ve antes de aceptar).
CREATE OR REPLACE FUNCTION public.errand_trip(p_order uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  who text := public.errand_party(p_order);
BEGIN
  IF who IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'role', who, 'status', o.status, 'started_at', o.started_at,
      'min_fee', coalesce(o.errand_min_fee, t.min_fee),
      'max_minutes', t.max_minutes,
      'deadline', public.errand_deadline(o.id),
      'cancel_requested_at', o.cancel_requested_at,
      'reported', EXISTS (SELECT 1 FROM public.errand_reports r WHERE r.order_id = o.id),
      'stops', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'position', s.position, 'place', s.place, 'done', s.done_at IS NOT NULL,
          'address', CASE WHEN who = 'offered' THEN NULL ELSE s.address END,
          'location', CASE WHEN who = 'offered' THEN NULL ELSE s.location END) ORDER BY s.position)
        FROM public.errand_stops s WHERE s.order_id = o.id), '[]'::jsonb))
    FROM public.orders o JOIN public.errand_types t ON t.id = o.errand_type
    WHERE o.id = p_order);
END $$;
REVOKE ALL ON FUNCTION public.errand_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_trip(uuid) TO authenticated;

-- Por dónde ha pasado el repartidor con este mandado, como [[lng, lat], ...] (los últimos 500 puntos). Solo su cliente,
-- el repartidor y el admin, y el cliente solo mientras el mandado sigue en curso.
CREATE OR REPLACE FUNCTION public.errand_trail(p_order uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN public.errand_party(p_order) IN ('client', 'driver', 'admin')
              AND (public.errand_party(p_order) = 'admin'
                   OR EXISTS (SELECT 1 FROM public.orders WHERE id = p_order AND status IN ('assigned', 'in_transit')))
    THEN coalesce((
      SELECT jsonb_agg(jsonb_build_array(c.lng, c.lat) ORDER BY c.created_at)
      FROM (SELECT k.lat, k.lng, k.created_at FROM public.order_location_crumbs k
            WHERE k.order_id = p_order
              AND k.created_at >= coalesce((SELECT assigned_at FROM public.orders WHERE id = p_order), '-infinity')
            ORDER BY k.created_at DESC LIMIT 500) c), '[]'::jsonb)
  END
$$;
REVOKE ALL ON FUNCTION public.errand_trail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.errand_trail(uuid) TO authenticated;

-- create_errand guarda el punto de cada parada. Se ajusta el cuerpo vigente (otras migraciones ya lo modificaron) en vez de
-- reescribirlo: después de crear las paradas, el cliente y el primer lugar toman el punto del pedido y cada lugar extra
-- el que mandó el cliente en p_places[].location.
DO $do$
DECLARE
  src text;
  marker constant text := 'SELECT new_id, i, stop_places[i], left(stops[i], 300) FROM generate_subscripts(stops, 1) AS i;';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_errand';
  IF position(marker IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar create_errand';
  END IF;
  src := replace(src, marker, marker || $patch$

  UPDATE public.errand_stops s
  SET location = jsonb_build_object('lat', (x.loc ->> 'lat')::float8, 'lng', (x.loc ->> 'lng')::float8)
  FROM (
    SELECT n.position,
           CASE WHEN n.place = 'client' THEN (SELECT o.delivery_location FROM public.orders o WHERE o.id = new_id)
                WHEN n.nth = 1 THEN p_pickup_location
                ELSE p_places -> (n.nth - 2)::int -> 'location' END AS loc
    FROM (SELECT st.position, st.place, row_number() OVER (PARTITION BY st.place ORDER BY st.position) AS nth
          FROM public.errand_stops st WHERE st.order_id = new_id) n
  ) x
  WHERE s.order_id = new_id AND s.position = x.position
    AND CASE WHEN public.geo_valid(x.loc)
             THEN (x.loc ->> 'lat')::float8 BETWEEN -90 AND 90 AND (x.loc ->> 'lng')::float8 BETWEEN -180 AND 180
             ELSE false END;
$patch$);
  EXECUTE src;
END $do$;

NOTIFY pgrst, 'reload schema';
