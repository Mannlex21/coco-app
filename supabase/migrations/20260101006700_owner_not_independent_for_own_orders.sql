-- El dueño de un negocio que tambien tiene el rol de repartidor recibia como oferta independiente los
-- pedidos de su propio negocio y, al aceptarlos, orders_guard_update lo trataba como dueño y respondia
-- "El repartidor no pertenece al negocio". Un independiente se queda con la tarifa del envio, asi que
-- el dueño no debe tomarlos por esa via: no se le ofrecen y, si intenta aceptar uno, recibe un mensaje claro.

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.driver_fee, o.expires_at, b.name AS business_name,
         b.delivery_mode, b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND OR ord.delivery_mode = 'own' THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
      AND d IS DISTINCT FROM ord.owner_id
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Tu parte $' || to_char(ord.driver_fee, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $function$;

CREATE OR REPLACE FUNCTION public.offer_open_orders_to_driver(p_driver_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, p_driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery'
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle)
      AND p_driver_id IS DISTINCT FROM b."ownerId"
      AND (
        -- Un mandado se le ofrece a todo independiente en linea mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        OR b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT o.kind, o.min_vehicle, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.owner_id = auth.uid() THEN
    RAISE EXCEPTION 'No puedes tomar como independiente un pedido de tu propio negocio: asígnalo a un repartidor del negocio';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN
    RAISE EXCEPTION 'Este pedido requiere un vehículo más grande que el que tienes en uso';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers
    WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'La oferta venció';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.notify_id],
    CASE WHEN ord.kind = 'errand' THEN 'Tu mandado fue tomado' ELSE 'Repartidor asignado' END,
    driver_name || ' tomó ' || CASE WHEN ord.kind = 'errand' THEN 'tu mandado' ELSE 'el pedido' END,
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $function$;

NOTIFY pgrst, 'reload schema';
