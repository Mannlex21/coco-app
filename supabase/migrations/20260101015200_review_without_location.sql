-- Entrega sin ubicacion reciente (GPS apagado o sin permiso): tambien se marca para revision, para que apagarlo no evite
-- el control. Solo con el mapa activado.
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
    ELSIF public.platform_setting('map_enabled') > 0 THEN
      NEW.needs_review := true;
    END IF;
  END IF;
  RETURN NEW;
END $$;
