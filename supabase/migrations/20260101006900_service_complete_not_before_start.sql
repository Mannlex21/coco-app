-- business_complete_service dejaba cerrar una cita confirmada antes de su hora (se cerro una de dentro de
-- dos dias). Ahora solo se cierra a partir de la hora de la cita, igual que "no asistio".

CREATE OR REPLACE FUNCTION public.business_complete_service(p_order_id uuid, p_final_amount numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, status, fulfillment, total_is_estimate, scheduled_for INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.status <> 'accepted' THEN
    RAISE EXCEPTION 'Solo se cierra una cita confirmada';
  END IF;
  IF ord.scheduled_for > now() THEN
    RAISE EXCEPTION 'La cita aún no empieza: no se puede cerrar antes de su hora';
  END IF;
  IF ord.total_is_estimate AND (p_final_amount IS NULL OR p_final_amount < 0) THEN
    RAISE EXCEPTION 'Indica el monto final del servicio';
  END IF;

  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'delivered', payment_status = 'paid', delivered_at = now(),
      subtotal = CASE WHEN total_is_estimate THEN p_final_amount ELSE subtotal END,
      total = CASE WHEN total_is_estimate THEN p_final_amount ELSE total END
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
END $function$;

NOTIFY pgrst, 'reload schema';
