-- 1) PIN de entrega obligatorio en los mandados que terminan con el cliente (el repartidor se protege de «nunca llegó» y de
--    contracargos). «Llevar o enviar» y «Varias paradas» sin regreso terminan con un tercero y siguen sin PIN: el PIN lo
--    recibe el cliente y no hay forma de hacérselo llegar a quien recibe.
--    create_errand avisa a la base con coco.errand_pin antes de insertar (la ruta y «regresa contigo» ya se conocen ahí).
CREATE OR REPLACE FUNCTION public.orders_set_pin_required() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  NEW.pin_required := NEW.business_id IS NOT NULL
    OR (NEW.kind = 'errand' AND coalesce(current_setting('coco.errand_pin', true), '') = 'on');
  NEW.pin_released_at := NULL;
  RETURN NEW;
END $$;

DO $do$
DECLARE
  src text;
  marker constant text := '-- orders_scope_check valida que p_delivery_address_id';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_errand';
  IF position(marker IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar create_errand';
  END IF;
  src := replace(src, marker, $patch$PERFORM set_config('coco.errand_pin',
    CASE WHEN t.route IN ('to_me', 'round_trip') OR (t.route = 'multi' AND p_return) THEN 'on' ELSE 'off' END, true);
  $patch$ || marker);
  EXECUTE src;
END $do$;

-- 2) Recorrido guardado en el pedido: al entregarlo se guarda una copia reducida (hasta ~300 puntos) del camino del repartidor
--    y de las paradas, para verlo en el historial. Los puntos sueltos (order_location_crumbs) se borran a los 30 días.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS route_snapshot jsonb;

CREATE OR REPLACE FUNCTION public.orders_route_snapshot() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  trail jsonb;
  stops jsonb;
BEGIN
  -- La copia solo se escribe al entregar: ningún otro cambio la toca.
  IF NOT (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND NEW.driver_id IS NOT NULL) THEN
    NEW.route_snapshot := OLD.route_snapshot;
    RETURN NEW;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_array(c.lng, c.lat) ORDER BY c.created_at), '[]'::jsonb) INTO trail
  FROM (
    SELECT k.lat, k.lng, k.created_at,
           row_number() OVER (ORDER BY k.created_at) AS rn,
           count(*) OVER () AS n
    FROM public.order_location_crumbs k
    WHERE k.order_id = NEW.id AND k.created_at >= coalesce(NEW.assigned_at, '-infinity')
  ) c
  WHERE c.rn % greatest(1, ceil(c.n / 300.0)::int) = 1 OR c.rn = c.n;

  IF NEW.kind = 'errand' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('place', s.place, 'done', true, 'location', s.location) ORDER BY s.position), '[]'::jsonb)
    INTO stops FROM public.errand_stops s WHERE s.order_id = NEW.id;
  ELSE
    stops := '[]'::jsonb;
    IF public.geo_valid(NEW.pickup_location) THEN
      stops := stops || jsonb_build_array(jsonb_build_object('place', 'place', 'done', true, 'location', NEW.pickup_location));
    END IF;
    IF public.geo_valid(NEW.delivery_location) THEN
      stops := stops || jsonb_build_array(jsonb_build_object('place', 'client', 'done', true, 'location', NEW.delivery_location));
    END IF;
  END IF;

  NEW.route_snapshot := CASE WHEN jsonb_array_length(trail) > 1 OR jsonb_array_length(stops) > 0
    THEN jsonb_build_object('trail', trail, 'stops', stops) END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_route_snapshot() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_zz_route_snapshot ON public.orders;
CREATE TRIGGER orders_zz_route_snapshot BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_route_snapshot();

NOTIFY pgrst, 'reload schema';
