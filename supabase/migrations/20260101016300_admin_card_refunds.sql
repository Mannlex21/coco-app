-- Devoluciones a tarjeta para el administrador: las que fallaron o siguen en espera, y reintentar.
CREATE OR REPLACE FUNCTION public.app_admin_card_refunds(p_all boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE(payment_id text, order_id uuid, business_name text, client_name text, client_phone text, amount numeric,
                status text, error text, created_at timestamptz, updated_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT p.mp_payment_id, p.order_id, b.name::text, o.client_name::text, o.client_phone::text, p.amount::numeric,
         p.status, p.error, p.created_at, p.updated_at
  FROM public.order_payments p
  JOIN public.orders o ON o.id = p.order_id
  LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE p.status IN ('refund_failed', 'refund_pending') OR (p_all AND p.status = 'refunded')
  ORDER BY CASE p.status WHEN 'refund_failed' THEN 0 WHEN 'refund_pending' THEN 1 ELSE 2 END, p.updated_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_retry_refund(p_payment_id text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  -- updated_at cambia solo si había fallado: un intento nuevo para Mercado Pago. Lo pendiente conserva su llave.
  UPDATE public.order_payments SET status = 'refund_pending', error = NULL, updated_at = now()
  WHERE mp_payment_id = p_payment_id AND status = 'refund_failed';
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.order_payments WHERE mp_payment_id = p_payment_id AND status = 'refund_pending') THEN
    RAISE EXCEPTION 'Esa devolución ya no está pendiente';
  END IF;
  PERFORM public.admin_log('retry_refund', 'order_payment', p_payment_id);
  PERFORM public.request_card_refunds();
END $$;

REVOKE ALL ON FUNCTION public.app_admin_card_refunds(boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_card_refunds(boolean, integer, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.app_admin_retry_refund(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_retry_refund(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
