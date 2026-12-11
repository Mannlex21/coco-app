-- Avisos de pedido a quien corresponde (10-Dic-2026).
--
-- Antes: a domicilio el cliente no recibia «aceptado», «en camino», «entregado» ni «cancelado por el
-- negocio» (solo los mandados avisaban al cliente); con «Yo entrego» el dueño recibia «Pedido asignado»
-- y los avances de su propia accion; el cliente no se enteraba cuando su pedido vencia porque el negocio
-- no respondio; liberar el PIN avisaba al propio repartidor-dueño; el aviso de citas sin confirmar iba
-- solo al dueño.
--
-- Regla: nunca se avisa a quien ejecuta la accion (auth.uid()); el cliente recibe todos los avances de
-- su pedido. Cada aviso sigue pasando por send_push (respeta notification_prefs). Las apps no duplican
-- esta logica.

-- 1) Pedido creado / aceptado / cancelado (cliente y negocio).
CREATE OR REPLACE FUNCTION public.orders_push_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  owner_id uuid;
  tz text;
BEGIN
  -- Mandado: no hay negocio. Solo se avisa al cliente si nadie lo tomo a tiempo.
  IF NEW.kind = 'errand' THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled'
       AND NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Mandado sin repartidor',
        'Ningún repartidor tomó tu mandado a tiempo. Puedes volver a pedirlo.',
        jsonb_build_object('type', 'errand_expired', 'orderId', NEW.id)
      );
    END IF;
    RETURN NEW;
  END IF;

  SELECT "ownerId", timezone INTO owner_id, tz FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_new'),
        CASE NEW.fulfillment WHEN 'service' THEN 'Nueva solicitud de cita' WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
        coalesce(NEW.client_name, 'Un cliente') || CASE WHEN NEW.scheduled_for IS NOT NULL THEN ' · ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI') ELSE '' END || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  -- (a) El negocio acepta: el cliente se entera en todos los modos (a domicilio incluido).
  ELSIF NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    PERFORM public.send_push(
      ARRAY[NEW.client_id],
      CASE NEW.fulfillment WHEN 'service' THEN 'Cita confirmada' WHEN 'delivery' THEN 'Pedido aceptado' ELSE 'Pedido confirmado' END,
      CASE WHEN NEW.scheduled_for IS NOT NULL
        THEN 'Te esperan el ' || to_char(NEW.scheduled_for AT TIME ZONE tz, 'DD/MM HH24:MI')
        ELSE 'El negocio está preparando tu pedido' END,
      jsonb_build_object('type', 'order_confirmed', 'orderId', NEW.id)
    );
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    -- (f) Cancelado por el negocio: el cliente se entera en todos los modos (a domicilio incluido).
    IF NEW.cancelled_by = 'business' THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE NEW.fulfillment WHEN 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El negocio canceló tu pedido'),
        jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    -- (g) Vencio porque el negocio no respondio (expire_pending_orders): avisa al negocio y al cliente.
    -- Va antes que el apartado: si vencio sin respuesta, la causa es el negocio, no el apartado.
    ELSIF NEW.cancelled_by = 'system' AND OLD.status = 'pending'
          AND NEW.cancellation_reason = 'El negocio no respondió a tiempo' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        CASE WHEN NEW.fulfillment = 'service'
          THEN 'El negocio no respondió y tu cita se canceló'
          ELSE 'El negocio no respondió y tu pedido se canceló' END,
        jsonb_build_object('type', 'order_expired_client', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' AND NEW.fulfillment = 'service' AND NEW.deposit_amount > 0
          AND NEW.deposit_paid_at IS NULL THEN
      PERFORM public.send_push(
        ARRAY[NEW.client_id],
        'Cita liberada',
        'No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        'Cita liberada por falta de apartado',
        coalesce(NEW.client_name, 'El cliente') || ' no pagó su apartado y el horario quedó libre',
        jsonb_build_object('type', 'deposit_expired', 'orderId', NEW.id)
      );
    -- Resto de cancelaciones del sistema (el cliente no respondió o rechazó un nuevo horario): el motivo
    -- real, no «No respondiste a tiempo», que culpaba al negocio.
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        public.business_notify_targets(NEW.business_id, 'orders_updates'),
        CASE WHEN NEW.fulfillment = 'service' THEN 'Cita cancelada' ELSE 'Pedido cancelado' END,
        coalesce(NEW.cancellation_reason, 'El pedido se canceló automáticamente'),
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

-- 2) Asignacion y avance del reparto (repartidor, negocio y cliente).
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
      PERFORM public.send_push(
        array_remove(ARRAY[NEW.client_id], actor),
        'Tu pedido va en camino', label || ' ya salió a entregar tu pedido',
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

-- 3) (h) Liberar el PIN: no se avisa a quien lo libera (el dueño que entrega él mismo).
CREATE OR REPLACE FUNCTION public.business_release_delivery_pin(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, driver_id, status, fulfillment, pin_required, pin_released_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.business_id IS NULL OR NOT public.has_business_permission(ord.business_id, 'orders_advance') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'delivery' OR ord.driver_id IS NULL OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo se libera el PIN de un pedido a domicilio con repartidor';
  END IF;
  IF NOT ord.pin_required OR ord.pin_released_at IS NOT NULL THEN
    RAISE EXCEPTION 'Este pedido ya no requiere PIN';
  END IF;

  PERFORM set_config('coco.pin_action', 'on', true);
  UPDATE public.orders SET pin_released_at = now() WHERE id = p_order_id;
  PERFORM set_config('coco.pin_action', 'off', true);
  UPDATE public.order_pins SET attempts = 0, locked_until = NULL WHERE order_id = p_order_id;

  PERFORM public.send_push(array_remove(ARRAY[ord.driver_id], auth.uid()), 'PIN liberado',
    'El negocio liberó el PIN: ya puedes confirmar la entrega.',
    jsonb_build_object('type', 'pin_released', 'orderId', p_order_id));
  PERFORM public.send_push(array_remove(ARRAY[ord.client_id], auth.uid()), 'Entrega sin PIN',
    'El negocio liberó el código de entrega de tu pedido.',
    jsonb_build_object('type', 'pin_released', 'orderId', p_order_id));
END $function$;

-- 4) (j) Citas sin confirmar: el aviso va a quien atiende los pedidos del negocio (como el resto de
-- avisos de pedidos), no solo al dueño. La suspension del negocio sigue yendo al dueño, igual que la
-- que hace el administrador (business_status).
CREATE OR REPLACE FUNCTION public.orders_unconfirmed_strike()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  lim integer := public.platform_setting('service_unconfirmed_limit')::integer;
  misses integer;
  biz record;
BEGIN
  IF lim <= 0 THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO misses
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.business_id = NEW.business_id AND o.fulfillment = 'service'
    AND o.status = 'cancelled' AND o.cancelled_by = 'system' AND o.accepted_at IS NULL
    AND o.cancellation_reason = 'El negocio no respondió a tiempo'
    AND o.updated_at > now() - make_interval(days => public.platform_setting('service_unconfirmed_days')::int)
    AND o.updated_at > coalesce(b.service_strikes_from, '-infinity');
  IF misses >= lim THEN
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses SET status = 'suspended' WHERE id = NEW.business_id AND status = 'active'
    RETURNING "ownerId", name INTO biz;
    PERFORM set_config('coco.business_admin', 'off', true);
    IF FOUND THEN
      PERFORM public.send_push(
        ARRAY[biz."ownerId"],
        'Negocio suspendido',
        biz.name || ' se suspendió por dejar vencer ' || misses || ' citas sin confirmar. Contacta a soporte.',
        jsonb_build_object('type', 'business_status')
      );
    END IF;
  ELSE
    PERFORM public.send_push(
      public.business_notify_targets(NEW.business_id, 'orders_updates'),
      'Cita sin confirmar',
      'Van ' || misses || ' de ' || lim || ' citas vencidas sin confirmar. Al llegar a ' || lim || ' tu negocio se suspende.',
      jsonb_build_object('type', 'strike_warning', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $function$;
