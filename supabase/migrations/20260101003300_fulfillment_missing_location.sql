CREATE OR REPLACE FUNCTION public.orders_check_business()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder", delivery_min_vehicle, fulfillment_modes, service_places, address, location,
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF biz.status IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;
  IF NEW.subtotal < biz."minOrder" THEN
    RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz."minOrder", 'FM999990.00');
  END IF;
  IF NOT NEW.fulfillment = ANY (biz.fulfillment_modes) THEN
    RAISE EXCEPTION 'Este negocio no ofrece esa forma de entrega';
  END IF;
  IF NEW.fulfillment = 'delivery' THEN
    NEW.min_vehicle := biz.delivery_min_vehicle;
  ELSE
    -- Sin repartidor no hay envio.
    NEW.total := NEW.total - NEW.delivery_cost;
    NEW.delivery_cost := 0;
    NEW.min_vehicle := NULL;
  END IF;

  IF NEW.fulfillment = 'service' THEN
    IF NEW.scheduled_for IS NULL OR NEW.scheduled_for <= now() THEN
      RAISE EXCEPTION 'Elige una fecha y hora futuras para la cita';
    END IF;
    IF NEW.scheduled_for > now() + interval '60 days' THEN
      RAISE EXCEPTION 'Solo se puede agendar con 60 días de anticipación';
    END IF;
    IF NEW.service_place IS NULL OR NOT NEW.service_place = ANY (biz.service_places) THEN
      RAISE EXCEPTION 'El negocio no atiende en ese lugar';
    END IF;
    IF jsonb_array_length(biz.hours) > 0 AND NOT public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for) THEN
      RAISE EXCEPTION 'El negocio no atiende a esa hora';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(NEW.business_id::text));
    IF NOT public.service_slot_free(NEW.business_id, NEW.scheduled_for, NULL) THEN
      RAISE EXCEPTION 'Ese horario ya no está disponible';
    END IF;
    -- El dueno tiene hasta 12 horas (o hasta la cita) para confirmar.
    NEW.expires_at := least(now() + interval '12 hours', NEW.scheduled_for);
  END IF;

  -- Recoger en tienda o ir al negocio: la direccion es la del negocio.
  IF NEW.fulfillment = 'pickup' OR NEW.service_place = 'at_business' THEN
    -- Si el negocio aun no guardo direccion o ubicacion, se conserva lo que mando la app.
    NEW.delivery_address_text := coalesce(nullif(btrim(biz.address), ''), NEW.delivery_address_text);
    NEW.delivery_location := coalesce(biz.location, NEW.delivery_location);
  END IF;
  RETURN NEW;
END $function$;

NOTIFY pgrst, 'reload schema';
