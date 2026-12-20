-- 1) Cancelar de comun acuerdo un pedido aceptado cuenta como cancelacion del negocio (entra en sus gratis del mes).
-- 2) El cliente puede decir que si asistio a una cita marcada como inasistencia: el plazo cuenta desde la cita.

DROP TRIGGER IF EXISTS orders_zz_mutual_cancel_fee ON public.orders;
CREATE TRIGGER orders_zz_mutual_cancel_fee BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled' AND NEW.cancelled_by = 'client'
        AND NEW.cancellation_reason = 'De común acuerdo' AND NEW.kind = 'business' AND NEW.fulfillment <> 'service'
        AND OLD.accepted_at IS NOT NULL)
  EXECUTE FUNCTION public.orders_cancel_fee();

CREATE OR REPLACE FUNCTION public.client_confirm_received(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET client_says_received_at = now()
  WHERE id = p_order_id AND client_id = auth.uid() AND status = 'cancelled' AND cancelled_by IN ('business', 'driver')
    AND accepted_at IS NOT NULL AND client_says_received_at IS NULL
    AND greatest(created_at, scheduled_for) > now() - interval '7 days';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se puede registrar en este pedido';
  END IF;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;

-- La inasistencia disputada se distingue en el nombre: asi la ven tambien las apps de admin ya instaladas.
CREATE OR REPLACE FUNCTION public.app_admin_fee_alerts()
  RETURNS TABLE (order_id uuid, name text, kind text, total numeric, happened_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id,
         (coalesce(b.name, u.name, 'Mandado')
           || CASE WHEN o.no_show AND o.client_says_received_at IS NOT NULL
                THEN ' · marcó «no asistió» y el cliente dice que sí fue' ELSE '' END)::text,
         CASE WHEN o.client_says_received_at IS NOT NULL THEN 'received_cancelled' ELSE 'auto_closed' END,
         o.total, coalesce(o.client_says_received_at, o.auto_closed_at)
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users u ON u.id = o.driver_id
  WHERE coalesce(o.client_says_received_at, o.auto_closed_at) > now() - interval '30 days'
  ORDER BY 5 DESC LIMIT 100;
END $$;

NOTIFY pgrst, 'reload schema';
