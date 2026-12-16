-- Aviso «tu pedido va en camino»: con repartidor INDEPENDIENTE el nombre que se muestra al cliente debe ser el
-- del repartidor, no el del negocio. Antes decía «Abarrotes Doña Chuy ya salió a entregar tu pedido» aunque lo
-- llevara un repartidor independiente, y parecía que el negocio había salido a entregarlo.
--
-- Solo cambia el texto de esa notificación (cliente). La de entrega («Tu pedido de <negocio> fue entregado») se
-- queda igual porque ahí sí se nombra el negocio del pedido. El resto de la función es idéntica a la de la
-- migración 20260101009400.
CREATE OR REPLACE FUNCTION public.orders_push_driver_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  errand boolean := NEW.kind = 'errand';
  actor uuid := auth.uid();  -- quien ejecuta el cambio (NULL si lo hace el sistema)
  label text;
BEGIN
  IF errand THEN
    label := 'Mandado';
  ELSE
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
    IF NOT FOUND THEN
      RETURN NEW;
    END IF;
    label := biz.name;
  END IF;

  -- (e) Asignado a un repartidor propio: se avisa al repartidor salvo que se lo haya asignado él mismo
  -- («Lo entrego yo»).
  IF OLD.status = 'accepted' AND NEW.status = 'assigned' AND NEW.driver_type = 'business' THEN
    IF actor IS DISTINCT FROM NEW.driver_id THEN
      PERFORM public.send_push(
        ARRAY[NEW.driver_id], 'Pedido asignado',
        label || ' · ' || NEW.delivery_address_text,
        jsonb_build_object('type', 'order_assigned', 'orderId', NEW.id)
      );
    END IF;
  -- Se lo quitan o lo cancelan con el repartidor ya asignado.
  ELSIF OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
        AND actor IS DISTINCT FROM OLD.driver_id
        AND NEW.status IN ('accepted', 'cancelled') THEN
    PERFORM public.send_push(
      ARRAY[OLD.driver_id],
      CASE WHEN NEW.status = 'cancelled' THEN 'Pedido cancelado' ELSE 'Pedido liberado' END,
      CASE
        WHEN errand THEN 'El cliente canceló el mandado'
        WHEN NEW.status = 'cancelled' THEN label || ' canceló el pedido'
        ELSE label || ' te quitó el pedido'
      END,
      jsonb_build_object('type', 'order_unassigned', 'orderId', NEW.id)
    );
  -- (b) En camino.
  ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    IF errand THEN
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Tu mandado va en camino', 'El repartidor ya va de regreso con tu mandado',
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
    ELSE
      -- Independiente: quien salió fue el repartidor. Propio / «lo entrego yo»: el negocio.
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Tu pedido va en camino',
        CASE WHEN NEW.driver_type = 'independent'
             THEN coalesce((SELECT u.name FROM public.users u WHERE u.id = NEW.driver_id), 'Tu repartidor')
             ELSE label END
          || ' ya salió a entregar tu pedido',
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
      -- (d) El negocio, salvo quien hizo el avance.
      PERFORM public.send_push(
        array_remove(public.business_notify_targets(NEW.business_id, 'drivers'), actor),
        'Pedido en camino', 'Ya salió a entregar el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
        jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
      );
    END IF;
  -- (c) Entregado.
  ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
    IF errand THEN
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Mandado entregado', 'Tu mandado fue entregado',
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
    ELSE
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Pedido entregado', 'Tu pedido de ' || label || ' fue entregado',
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        array_remove(public.business_notify_targets(NEW.business_id, 'drivers'), actor),
        'Pedido entregado', 'Se entregó el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
        jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;
