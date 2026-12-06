-- Endurece las funciones de mandados: la marca coco.errand_action se apaga al terminar, para que no
-- quede activa si varias llamadas comparten una transaccion.

CREATE OR REPLACE FUNCTION public.client_respond_counteroffer(p_counteroffer_id uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  c public.order_counteroffers;
  ord record;
BEGIN
  SELECT * INTO c FROM public.order_counteroffers WHERE id = p_counteroffer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  SELECT client_id, status, driver_id, subtotal INTO ord FROM public.orders WHERE id = c.order_id FOR UPDATE;
  IF ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Contraoferta no encontrada';
  END IF;
  IF c.status <> 'pending' OR c.expires_at <= now() THEN
    RAISE EXCEPTION 'La contraoferta ya no está vigente';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.order_counteroffers SET status = 'rejected' WHERE id = c.id;
    PERFORM public.send_push(
      ARRAY[c.driver_id], 'Contraoferta rechazada',
      'El cliente no aceptó tu tarifa de $' || to_char(c.amount, 'FM999990.00'),
      jsonb_build_object('type', 'counteroffer_rejected', 'orderId', c.order_id)
    );
    RETURN;
  END IF;

  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o cancelado';
  END IF;
  IF c.driver_id NOT IN (SELECT public.available_independents()) THEN
    UPDATE public.order_counteroffers SET status = 'expired' WHERE id = c.id;
    RAISE EXCEPTION 'Ese repartidor ya no está disponible';
  END IF;

  -- Primero la contraoferta, para que el trigger no la marque como vencida.
  UPDATE public.order_counteroffers SET status = 'accepted' WHERE id = c.id;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'assigned', driver_id = c.driver_id, driver_type = 'independent',
      delivery_cost = c.amount, total = subtotal + c.amount
  WHERE id = c.order_id;
  PERFORM set_config('coco.errand_action', 'off', true);

  PERFORM public.send_push(
    ARRAY[c.driver_id], 'Contraoferta aceptada',
    'Tu tarifa de $' || to_char(c.amount, 'FM999990.00') || ' fue aceptada',
    jsonb_build_object('type', 'order_assigned', 'orderId', c.order_id)
  );
END $$;

CREATE OR REPLACE FUNCTION public.cancel_errand(p_order_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Indica el motivo';
  END IF;
  SELECT kind, client_id, status, advance_collected_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.status NOT IN ('accepted', 'assigned') THEN
    RAISE EXCEPTION 'Ya no puedes cancelar este mandado';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'El repartidor ya recogió tu dinero: contacta a soporte para cancelar';
  END IF;

  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders
  SET status = 'cancelled', cancelled_by = 'client', cancellation_reason = left(btrim(p_reason), 200)
  WHERE id = p_order_id;
  PERFORM set_config('coco.errand_action', 'off', true);
END $$;

CREATE OR REPLACE FUNCTION public.driver_collect_advance(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
BEGIN
  SELECT kind, status, driver_id, errand_payment, subtotal, advance_collected_at INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF ord.status <> 'assigned' OR ord.errand_payment <> 'driver_picks_up' OR ord.subtotal <= 0 THEN
    RAISE EXCEPTION 'Este mandado no requiere recoger dinero ahora';
  END IF;
  IF ord.advance_collected_at IS NOT NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('coco.errand_action', 'on', true);
  UPDATE public.orders SET advance_collected_at = now() WHERE id = p_order_id;
  PERFORM set_config('coco.errand_action', 'off', true);
END $$;

NOTIFY pgrst, 'reload schema';
