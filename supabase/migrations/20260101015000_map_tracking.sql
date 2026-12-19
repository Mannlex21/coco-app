-- Mapa, referencia de entrega y ubicacion del repartidor. No toca tarifas ni zonas: la zona sigue saliendo de
-- address_parts y el envio de municipality_fees / business_coverage.
--  * platform_settings map_enabled y tracking_accuracy (la pantalla de ajustes del admin las muestra sola).
--  * mx_zones.center_lat/lng: solo para centrar el mapa (los datos llegan en la migracion siguiente).
--  * orders.delivery_reference / delivered_location / needs_review: los pone la base, nunca la app.
--  * driver_current_location (Realtime) y order_location_crumbs: solo se escriben con driver_report_location y solo
--    con un pedido en camino.

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('map_enabled', 1, 'Apagado: las apps no cargan el mapa ni el buscador, y no se envía ni se ve la ubicación del repartidor',
   'Mapa activado', 'bool', 0, 1),
  ('tracking_accuracy', 2, '1 = baja (cada 60 s, unos 500 m), 2 = media (30 s, 100 m), 3 = alta (5 s, 10 m). Más precisión gasta más batería y mensajes',
   'Precisión del seguimiento', 'int', 1, 3)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.mx_zones
  ADD COLUMN IF NOT EXISTS center_lat double precision,
  ADD COLUMN IF NOT EXISTS center_lng double precision;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_reference text,
  ADD COLUMN IF NOT EXISTS delivered_location jsonb,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;

-- ---------- Ubicacion del repartidor ----------
CREATE TABLE IF NOT EXISTS public.driver_current_location (
  driver_id  uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  lat        double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng        double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_current_location ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_current_location FROM anon, authenticated;
GRANT SELECT ON public.driver_current_location TO authenticated;
-- La ve el propio repartidor y quien puede ver un pedido suyo que va en camino (la subconsulta respeta el RLS de
-- orders: su cliente, el negocio y el admin).
DROP POLICY IF EXISTS driver_current_location_read ON public.driver_current_location;
CREATE POLICY driver_current_location_read ON public.driver_current_location FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR (
      updated_at > now() - interval '5 minutes'
      AND (SELECT s.value FROM public.platform_settings s WHERE s.key = 'map_enabled') > 0
      AND EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.driver_id = driver_current_location.driver_id AND o.status = 'in_transit')
    )
  );

CREATE TABLE IF NOT EXISTS public.order_location_crumbs (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_location_crumbs_order_idx ON public.order_location_crumbs (order_id, created_at);
CREATE INDEX IF NOT EXISTS order_location_crumbs_created_idx ON public.order_location_crumbs (created_at);
ALTER TABLE public.order_location_crumbs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_location_crumbs FROM anon, authenticated;
GRANT SELECT ON public.order_location_crumbs TO authenticated;
DROP POLICY IF EXISTS order_location_crumbs_admin ON public.order_location_crumbs;
CREATE POLICY order_location_crumbs_admin ON public.order_location_crumbs FOR SELECT TO authenticated
  USING (public.is_admin());

-- Devuelve false si no se guardo nada porque no hace falta (mapa apagado o sin pedido en camino): la app deja de enviar.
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
    SELECT 1 FROM public.orders WHERE driver_id = me AND status = 'in_transit' AND fulfillment = 'delivery'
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
    WHERE o.driver_id = me AND o.status = 'in_transit' AND o.fulfillment = 'delivery';
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.driver_report_location(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_report_location(double precision, double precision) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                 AND schemaname = 'public' AND tablename = 'driver_current_location') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_current_location;
  END IF;
END $$;

SELECT cron.schedule('purge-driver-locations', '17 4 * * *', $$
  DELETE FROM public.order_location_crumbs WHERE created_at < now() - interval '30 days';
  DELETE FROM public.driver_current_location WHERE updated_at < now() - interval '1 day';
$$);

-- ---------- Datos de entrega del pedido ----------
-- {lat,lng} utilizable: numeros y distinto de (0,0), el valor "vacio".
CREATE OR REPLACE FUNCTION public.geo_valid(p jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT coalesce(jsonb_typeof(p -> 'lat') = 'number' AND jsonb_typeof(p -> 'lng') = 'number'
                  AND ((p ->> 'lat')::float8 <> 0 OR (p ->> 'lng')::float8 <> 0), false)
$$;

-- Distancia en metros (haversine).
CREATE OR REPLACE FUNCTION public.geo_distance_m(a jsonb, b jsonb) RETURNS double precision
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT 12742000 * asin(sqrt(
    sin(radians((b ->> 'lat')::float8 - (a ->> 'lat')::float8) / 2) ^ 2
    + cos(radians((a ->> 'lat')::float8)) * cos(radians((b ->> 'lat')::float8))
      * sin(radians((b ->> 'lng')::float8 - (a ->> 'lng')::float8) / 2) ^ 2))
$$;

CREATE OR REPLACE FUNCTION public.orders_geo() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  pos record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Copia fija de las referencias de la direccion: editarla despues no cambia el pedido.
    NEW.delivery_reference := (
      SELECT left(nullif(btrim(a.address_parts ->> 'notes'), ''), 100) FROM public.user_addresses a
      WHERE a.id = NEW.address_id AND a.user_id = NEW.client_id);
    NEW.delivered_location := NULL;
    NEW.needs_review := false;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    NEW.delivery_reference := OLD.delivery_reference;
    NEW.delivered_location := OLD.delivered_location;
    NEW.needs_review := OLD.needs_review;
  END IF;
  -- Solo cuando lo entrega el propio repartidor: la app manda su posicion justo antes de marcar entregado.
  IF OLD.status = 'in_transit' AND NEW.status = 'delivered' AND NEW.fulfillment = 'delivery'
     AND NEW.driver_id = auth.uid() THEN
    SELECT l.lat, l.lng INTO pos FROM public.driver_current_location l
    WHERE l.driver_id = NEW.driver_id AND l.updated_at > now() - interval '2 minutes';
    IF FOUND THEN
      NEW.delivered_location := jsonb_build_object('lat', pos.lat, 'lng', pos.lng);
      NEW.needs_review := public.geo_valid(NEW.delivery_location)
        AND public.geo_distance_m(NEW.delivery_location, NEW.delivered_location) > 200;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_geo() FROM PUBLIC, anon, authenticated;
-- "zz": corre despues de las validaciones de orders.
DROP TRIGGER IF EXISTS orders_zz_geo ON public.orders;
CREATE TRIGGER orders_zz_geo BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_geo();
