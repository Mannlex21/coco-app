-- app-driver: lo que faltaba en la base para que el repartidor trabaje.
--  * orders_guard_update: el repartidor del pedido solo avanza assigned -> in_transit -> delivered
--    (al entregar queda pagado: efectivo) o lo libera con driver_release_order. Antes cualquier
--    repartidor podia escribir cualquier estado.
--  * RLS: un repartidor solo ve pedidos propios o que se le ofrecieron (order_offers), no todos
--    los aceptados; y solo actualiza los suyos (tomar un pedido es accept_independent_order,
--    que ahora exige que se le haya ofrecido).
--  * Ofertas: quien se pone En linea recibe las ofertas abiertas que se hicieron antes.
--  * Avisos push al repartidor (pedido asignado, quitado o cancelado; invitacion) y al dueno
--    (en camino, entregado, liberado, invitacion aceptada o rechazada, repartidor se sale).

-- ---------- Guardia de pedidos ----------
CREATE OR REPLACE FUNCTION public.orders_guard_update() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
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
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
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
        NULL;
      ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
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
END $$;

-- ---------- Tomar una oferta: solo si se le ofrecio ----------
CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede tomar pedidos';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND is_online
  ) THEN
    RAISE EXCEPTION 'Ponte en línea para tomar pedidos';
  END IF;
  IF public.driver_on_shift(auth.uid()) THEN
    RAISE EXCEPTION 'Estás en turno con tu negocio';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = auth.uid() AND bd.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND independent_mode
  ) THEN
    RAISE EXCEPTION 'Activa el modo independiente para tomar pedidos de otros negocios';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un pedido en curso';
  END IF;

  SELECT o.business_id, o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Repartidor asignado',
    driver_name || ' tomó el pedido',
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

-- ---------- RLS de repartidor ----------
-- Funcion aparte: orders -> order_offers -> orders formaria un ciclo de politicas.
CREATE OR REPLACE FUNCTION public.is_offered_to_me(p_order_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  )
$$;
REVOKE ALL ON FUNCTION public.is_offered_to_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_offered_to_me(uuid) TO authenticated;

DROP POLICY IF EXISTS orders_driver_select ON public.orders;
CREATE POLICY orders_driver_select ON public.orders FOR SELECT TO authenticated
  USING (
    driver_id = auth.uid()
    OR (driver_id IS NULL AND status = 'accepted' AND public.is_driver() AND public.is_offered_to_me(id))
  );
DROP POLICY IF EXISTS orders_driver_update ON public.orders;
CREATE POLICY orders_driver_update ON public.orders FOR UPDATE TO authenticated
  USING (public.is_driver() AND driver_id = auth.uid())
  WITH CHECK (driver_id = auth.uid());

-- ---------- El repartidor suelta un pedido que aun no recogio ----------
CREATE OR REPLACE FUNCTION public.driver_release_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  SELECT o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'assigned' THEN
    RAISE EXCEPTION 'Solo puedes soltar un pedido que aún no recoges';
  END IF;

  PERFORM set_config('coco.driver_release', 'on', true);
  UPDATE public.orders SET status = 'accepted' WHERE id = p_order_id;

  SELECT coalesce(name, 'El repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Pedido liberado',
    driver_name || ' soltó el pedido; vuelve a estar sin repartidor',
    jsonb_build_object('type', 'order_released', 'orderId', p_order_id)
  );
END $$;
REVOKE ALL ON FUNCTION public.driver_release_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_release_order(uuid) TO authenticated;

-- ---------- Al ponerse En linea: ofertas que ya estaban abiertas ----------
CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers (order_id, driver_id)
    SELECT o.id, NEW.driver_id
    FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL AND b."autoAssignIndependents"
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_online_offers() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS driver_online_offers ON public.driver_availability;
CREATE TRIGGER driver_online_offers AFTER INSERT OR UPDATE OF is_online, independent_mode
  ON public.driver_availability
  FOR EACH ROW WHEN (NEW.is_online)
  EXECUTE FUNCTION public.driver_online_offers();

-- ---------- Avisos por cambios en pedidos (repartidor y dueno) ----------
CREATE OR REPLACE FUNCTION public.orders_push_driver_notify() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
BEGIN
  SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- El dueno asigna a un repartidor propio.
  IF OLD.status = 'accepted' AND NEW.status = 'assigned' AND NEW.driver_type = 'business' THEN
    PERFORM public.send_push(
      ARRAY[NEW.driver_id], 'Pedido asignado',
      biz.name || ' · ' || NEW.delivery_address_text,
      jsonb_build_object('type', 'order_assigned', 'orderId', NEW.id)
    );
  -- El dueno lo libera o lo cancela con el repartidor ya asignado.
  ELSIF OLD.driver_id IS NOT NULL AND OLD.status IN ('assigned', 'in_transit')
        AND auth.uid() IS DISTINCT FROM OLD.driver_id
        AND NEW.status IN ('accepted', 'cancelled') THEN
    PERFORM public.send_push(
      ARRAY[OLD.driver_id],
      CASE WHEN NEW.status = 'cancelled' THEN 'Pedido cancelado' ELSE 'Pedido liberado' END,
      CASE WHEN NEW.status = 'cancelled' THEN biz.name || ' canceló el pedido' ELSE biz.name || ' te quitó el pedido' END,
      jsonb_build_object('type', 'order_unassigned', 'orderId', NEW.id)
    );
  -- El repartidor avanza el pedido.
  ELSIF OLD.status = 'assigned' AND NEW.status = 'in_transit' THEN
    PERFORM public.send_push(
      ARRAY[biz."ownerId"], 'Pedido en camino', 'Ya salió a entregar el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
      jsonb_build_object('type', 'order_in_transit', 'orderId', NEW.id)
    );
  ELSIF OLD.status = 'in_transit' AND NEW.status = 'delivered' THEN
    PERFORM public.send_push(
      ARRAY[biz."ownerId"], 'Pedido entregado', 'Se entregó el pedido de ' || coalesce(NEW.client_name, 'tu cliente'),
      jsonb_build_object('type', 'order_delivered', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_push_driver_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_push_driver ON public.orders;
CREATE TRIGGER orders_push_driver AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.orders_push_driver_notify();

-- ---------- Avisos por vinculos negocio-repartidor ----------
CREATE OR REPLACE FUNCTION public.business_drivers_push_notify() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  driver_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT name INTO biz FROM public.businesses WHERE id = NEW.business_id;
    PERFORM public.send_push(
      ARRAY[NEW.driver_id], 'Invitación de un negocio',
      coalesce(biz.name, 'Un negocio') || ' quiere agregarte como repartidor',
      jsonb_build_object('type', 'driver_invitation')
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
    SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = NEW.driver_id;
    PERFORM public.send_push(
      ARRAY[biz."ownerId"], 'Repartidor vinculado',
      driver_name || ' aceptó unirse a ' || biz.name,
      jsonb_build_object('type', 'driver_accepted')
    );
    RETURN NEW;
  END IF;

  -- DELETE: solo avisa si lo hizo el propio repartidor (rechazar o salirse).
  IF auth.uid() IS NOT DISTINCT FROM OLD.driver_id THEN
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = OLD.business_id;
    IF FOUND THEN
      SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = OLD.driver_id;
      PERFORM public.send_push(
        ARRAY[biz."ownerId"],
        CASE WHEN OLD.status = 'pending' THEN 'Invitación rechazada' ELSE 'Repartidor se salió' END,
        CASE WHEN OLD.status = 'pending'
          THEN driver_name || ' rechazó unirse a ' || biz.name
          ELSE driver_name || ' ya no es repartidor de ' || biz.name END,
        jsonb_build_object('type', 'driver_left')
      );
    END IF;
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.business_drivers_push_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS business_drivers_push_insert ON public.business_drivers;
CREATE TRIGGER business_drivers_push_insert AFTER INSERT ON public.business_drivers
  FOR EACH ROW EXECUTE FUNCTION public.business_drivers_push_notify();
DROP TRIGGER IF EXISTS business_drivers_push_accept ON public.business_drivers;
CREATE TRIGGER business_drivers_push_accept AFTER UPDATE OF status ON public.business_drivers
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'active')
  EXECUTE FUNCTION public.business_drivers_push_notify();
DROP TRIGGER IF EXISTS business_drivers_push_delete ON public.business_drivers;
CREATE TRIGGER business_drivers_push_delete AFTER DELETE ON public.business_drivers
  FOR EACH ROW EXECUTE FUNCTION public.business_drivers_push_notify();

-- ---------- Realtime: ofertas e invitaciones llegan sin recargar ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_offers') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_offers;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'business_drivers') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.business_drivers;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
