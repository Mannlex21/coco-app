-- Motivos de «Reportar un problema» propios de los mandados.
ALTER TABLE public.order_incidents DROP CONSTRAINT IF EXISTS order_incidents_kind_check;
ALTER TABLE public.order_incidents ADD CONSTRAINT order_incidents_kind_check CHECK (kind IN
  ('client_unreachable', 'wrong_address', 'business_delay', 'place_closed', 'not_available', 'not_enough_money', 'other'));

CREATE OR REPLACE FUNCTION public.driver_report_problem(p_order_id uuid, p_kind text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  label text;
BEGIN
  SELECT o.kind, o.business_id, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id;
  IF NOT FOUND OR ord.driver_id IS DISTINCT FROM auth.uid() OR ord.status NOT IN ('assigned', 'in_transit') THEN
    RAISE EXCEPTION 'Solo puedes reportar un problema de un pedido tuyo en curso';
  END IF;

  IF (ord.kind = 'errand' AND p_kind = 'business_delay')
     OR (ord.kind <> 'errand' AND p_kind IN ('place_closed', 'not_available', 'not_enough_money')) THEN
    RAISE EXCEPTION 'Ese motivo no aplica a este pedido';
  END IF;

  INSERT INTO public.order_incidents (order_id, driver_id, kind, note)
  VALUES (p_order_id, auth.uid(), p_kind, nullif(btrim(coalesce(p_note, '')), ''));

  label := CASE p_kind
    WHEN 'client_unreachable' THEN 'El cliente no contesta'
    WHEN 'wrong_address' THEN 'La dirección no existe o es incorrecta'
    WHEN 'business_delay' THEN 'El pedido no está listo en el negocio'
    WHEN 'place_closed' THEN 'El lugar está cerrado'
    WHEN 'not_available' THEN 'No hay lo que pidió el cliente'
    WHEN 'not_enough_money' THEN 'No alcanza el dinero del mandado'
    ELSE 'Problema con el pedido'
  END;
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'drivers', ord.owner_id), CASE WHEN ord.kind = 'errand' THEN 'Problema con tu mandado' ELSE 'Problema con un pedido' END,
    label || coalesce(': ' || left(nullif(btrim(coalesce(p_note, '')), ''), 100), ''),
    jsonb_build_object('type', 'order_incident', 'orderId', p_order_id)
  );
END $function$;

NOTIFY pgrst, 'reload schema';
