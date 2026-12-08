-- Integridad de los pedidos creados por el cliente.
-- El cliente inserta orders y order_items directo con la API, asi que el servidor debe decidir:
--   1. Estado inicial: un pedido nuevo siempre nace 'pending' / 'pending' sin repartidor ni fechas
--      de cierre (antes se podia crear ya 'delivered' y 'paid').
--   2. Precios: price_at_order y los extras salen del catalogo, no de lo que mande el cliente;
--      el producto debe ser del negocio del pedido y la cantidad >= 1.
--   3. Montos: subtotal, envio y total se recalculan desde los articulos (antes el cliente podia
--      pagar el minimo por articulos de mas valor).
--   4. Un negocio que no esta 'active' (p. ej. pendiente de aprobacion) no recibe pedidos.

-- ---------- orders_guard_update: bandera para el recalculo de montos ----------
CREATE OR REPLACE FUNCTION public.orders_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- Las funciones de mandados (contraofertas, cancelar, cobrar el adelanto) activan esta marca.
  IF OLD.kind = 'errand' AND current_setting('coco.errand_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- La reprogramacion de una cita la hace business_reschedule_service.
  IF current_setting('coco.service_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- order_items_resync_total recalcula subtotal, envio y total al agregar los articulos del pedido.
  IF current_setting('coco.order_items_action', true) = 'on' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.deposit_refund IS DISTINCT FROM OLD.deposit_refund
     OR NEW.deposit_refund_due_at IS DISTINCT FROM OLD.deposit_refund_due_at
     OR NEW.deposit_refunded_at IS DISTINCT FROM OLD.deposit_refunded_at
     OR NEW.refund_evidence_url IS DISTINCT FROM OLD.refund_evidence_url
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.errand_type IS DISTINCT FROM OLD.errand_type
     OR NEW.errand_description IS DISTINCT FROM OLD.errand_description
     OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
     OR NEW.pickup_location IS DISTINCT FROM OLD.pickup_location
     OR NEW.errand_payment IS DISTINCT FROM OLD.errand_payment
     OR NEW.advance_collected_at IS DISTINCT FROM OLD.advance_collected_at
     OR NEW.min_vehicle IS DISTINCT FROM OLD.min_vehicle
     OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
     OR NEW.fulfillment IS DISTINCT FROM OLD.fulfillment
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for
     OR NEW.service_place IS DISTINCT FROM OLD.service_place
     OR NEW.deposit_amount IS DISTINCT FROM OLD.deposit_amount
     OR NEW.deposit_paid_at IS DISTINCT FROM OLD.deposit_paid_at
     OR NEW.no_show IS DISTINCT FROM OLD.no_show
     OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
     OR NEW.deposit_due_at IS DISTINCT FROM OLD.deposit_due_at
     OR NEW.total_is_estimate IS DISTINCT FROM OLD.total_is_estimate THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente, los montos ni el vencimiento del pedido';
  END IF;

  IF NEW.cancelled_by = 'system' AND OLD.cancelled_by IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'La cancelacion automatica solo la realiza el sistema';
  END IF;

  owns := public.is_business_owner(OLD.business_id);

  IF owns THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'El negocio no puede cambiar el estado de pago';
    END IF;

    IF NEW.status = OLD.status THEN
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        RAISE EXCEPTION 'El repartidor solo se cambia al asignar o liberar el pedido';
      END IF;
    ELSIF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= now() THEN
        RAISE EXCEPTION 'El pedido expiro: ya no se puede aceptar';
      END IF;
      IF OLD.fulfillment = 'service' AND OLD.scheduled_for <= now() THEN
        RAISE EXCEPTION 'La fecha de la cita ya pasó';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF OLD.fulfillment <> 'delivery' OR NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' AND OLD.fulfillment = 'pickup' THEN
      -- Recogida en tienda: la cierra el dueno y se cobra en el momento (una cita se cierra con business_complete_service).
      NEW.payment_status := 'paid';
    ELSIF OLD.status = 'assigned' AND NEW.status = 'accepted' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSIF OLD.status IN ('pending','accepted','assigned') AND NEW.status = 'cancelled' THEN
      IF NEW.cancellation_reason IS NULL OR btrim(NEW.cancellation_reason) = '' THEN
        RAISE EXCEPTION 'Indica el motivo de la cancelacion';
      END IF;
      NEW.cancelled_by := 'business';
    ELSE
      RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;

  -- Repartidor del pedido. Asignar o cambiar de repartidor no pasa por aqui: lo hacen el dueno
  -- o accept_independent_order, donde OLD.driver_id aun no es el usuario.
  IF NOT owns AND OLD.driver_id = uid THEN
    IF OLD.status = 'assigned' AND NEW.status = 'accepted'
       AND current_setting('coco.driver_release', true) = 'on' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSE
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
         OR NEW.driver_type IS DISTINCT FROM OLD.driver_type
         OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
         OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason THEN
        RAISE EXCEPTION 'El repartidor solo puede avanzar el estado de su pedido';
      END IF;
      IF NEW.status = OLD.status THEN
        IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
          RAISE EXCEPTION 'El pago se registra al confirmar la entrega';
        END IF;
      ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
        -- Mandado "paso por el dinero": no sale sin haber recogido el adelanto del cliente.
        IF OLD.kind = 'errand' AND OLD.errand_payment = 'driver_picks_up' AND OLD.subtotal > 0
           AND OLD.advance_collected_at IS NULL THEN
          RAISE EXCEPTION 'Primero recoge el dinero con el cliente';
        END IF;
      ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
        IF current_setting('coco.delivery_confirm', true) IS DISTINCT FROM 'on' THEN
          RAISE EXCEPTION 'La entrega se confirma con confirm_delivery';
        END IF;
        NEW.payment_status := 'paid'; -- cobro en efectivo al entregar
      ELSE
        RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$;

-- ---------- 1. Estado inicial y negocio disponible ----------
CREATE OR REPLACE FUNCTION public.orders_force_initial_state() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz_status text;
BEGIN
  -- Sin sesion (cron, funciones internas, SQL del admin) no se toca nada.
  IF auth.uid() IS NULL OR NEW.kind <> 'business' THEN
    RETURN NEW;
  END IF;

  SELECT status INTO biz_status FROM public.businesses WHERE id = NEW.business_id;
  IF biz_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;

  NEW.status := 'pending';
  NEW.payment_status := 'pending';
  NEW.driver_id := NULL;
  NEW.driver_type := NULL;
  NEW.vehicle_id := NULL;
  NEW.accepted_at := NULL;
  NEW.delivered_at := NULL;
  NEW.cancelled_by := NULL;
  NEW.cancellation_reason := NULL;
  NEW.advance_collected_at := NULL;
  NEW.platform_fee := 0;
  NEW.shipping_credit := 0;
  IF NEW.fulfillment <> 'delivery' THEN
    NEW.driver_fee := 0;
    NEW.free_shipping := false;
    NEW.shipping_sponsor := NULL;
  END IF;
  -- Las citas fijan su vencimiento en orders_check_business; el resto lo fija orders_set_expiry.
  IF NEW.fulfillment <> 'service' THEN
    NEW.expires_at := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_force_initial_state() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_force_initial_state ON public.orders;
-- Orden alfabetico: despues de orders_check_business / orders_fill_client y antes de orders_price / orders_set_expiry.
CREATE TRIGGER orders_force_initial_state BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_force_initial_state();

-- ---------- 2. Precios de los articulos ----------
CREATE OR REPLACE FUNCTION public.order_items_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  prod record;
  opt record;
  m jsonb;
  mods jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT status, business_id, kind, fulfillment INTO ord FROM public.orders WHERE id = NEW.order_id;
  -- Las citas las crea book_service con los precios del catalogo.
  IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
    RETURN NEW;
  END IF;
  IF ord.status <> 'pending' THEN
    RAISE EXCEPTION 'El pedido ya no admite cambios';
  END IF;
  IF NEW.quantity < 1 THEN
    RAISE EXCEPTION 'La cantidad debe ser al menos 1';
  END IF;

  SELECT business_id, price INTO prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR prod.business_id <> ord.business_id THEN
    RAISE EXCEPTION 'El producto no pertenece a este negocio';
  END IF;
  NEW.price_at_order := prod.price;

  IF jsonb_typeof(NEW.selected_modifiers) <> 'array' THEN
    RAISE EXCEPTION 'Extras no válidos';
  END IF;
  FOR m IN SELECT value FROM jsonb_array_elements(NEW.selected_modifiers) LOOP
    SELECT o.name, o.extra_price INTO opt
    FROM public.modifier_options o
    JOIN public.modifier_groups g ON g.id = o.modifier_group_id
    JOIN public.product_modifiers pm ON pm.modifier_group_id = o.modifier_group_id
    WHERE pm.product_id = NEW.product_id AND o.name = m->>'name' AND o.is_available AND g.is_available
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La opción "%" ya no está disponible', m->>'name';
    END IF;
    mods := mods || jsonb_build_array(jsonb_build_object('name', opt.name, 'price', opt.extra_price));
  END LOOP;
  NEW.selected_modifiers := mods;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_items_price() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS order_items_price ON public.order_items;
CREATE TRIGGER order_items_price BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_price();

-- ---------- 3. Montos desde los articulos ----------
-- Los articulos se insertan despues del pedido: al llegar, subtotal, envio y total se vuelven a
-- calcular con los precios del catalogo. El minimo del negocio se vuelve a validar con el subtotal real.
CREATE OR REPLACE FUNCTION public.order_items_resync_total() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v_order uuid;
  ord record;
  p record;
  sub numeric;
  min_order numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  FOR v_order IN SELECT DISTINCT order_id FROM new_rows LOOP
    SELECT business_id, kind, fulfillment, delivery_location INTO ord FROM public.orders WHERE id = v_order;
    IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
      CONTINUE;
    END IF;
    SELECT coalesce(sum(i.quantity * (i.price_at_order
             + (SELECT coalesce(sum((x->>'price')::numeric), 0) FROM jsonb_array_elements(i.selected_modifiers) x))), 0)
      INTO sub
    FROM public.order_items i WHERE i.order_id = v_order;

    SELECT "minOrder" INTO min_order FROM public.businesses WHERE id = ord.business_id;
    IF sub < coalesce(min_order, 0) THEN
      RAISE EXCEPTION 'El pedido mínimo es $%', to_char(min_order, 'FM999990.00');
    END IF;

    SELECT * INTO p FROM public.delivery_pricing(ord.business_id, ord.fulfillment, sub, ord.delivery_location);
    PERFORM set_config('coco.order_items_action', 'on', true);
    UPDATE public.orders
    SET subtotal = sub,
        delivery_cost = p.delivery_cost,
        driver_fee = p.driver_fee,
        free_shipping = p.free_shipping,
        shipping_sponsor = p.sponsor,
        total = sub + p.delivery_cost
    WHERE id = v_order;
    PERFORM set_config('coco.order_items_action', 'off', true);
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.order_items_resync_total() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS order_items_resync_total ON public.order_items;
CREATE TRIGGER order_items_resync_total AFTER INSERT ON public.order_items
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.order_items_resync_total();
