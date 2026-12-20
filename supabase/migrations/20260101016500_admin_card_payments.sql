-- Todos los pagos con tarjeta de pedidos, con el reparto ya anotado, para cuadrar contra Mercado Pago.
CREATE OR REPLACE FUNCTION public.app_admin_card_payments(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE(payment_id text, order_id uuid, business_name text, client_name text, order_status text, status text,
                amount numeric, mp_fee numeric, business_credit numeric, driver_credit numeric, platform_fee numeric,
                created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT p.mp_payment_id, p.order_id, b.name::text, o.client_name::text, o.status::text, p.status,
         p.amount::numeric, p.mp_fee::numeric,
         -- Nulos hasta que el pedido se entrega: antes no se abona a nadie.
         (SELECT -sum(l.amount) FROM public.business_ledger l WHERE l.order_id = o.id AND l.kind = 'card_sale')::numeric,
         (SELECT -sum(d.amount) FROM public.driver_ledger d WHERE d.order_id = o.id AND d.kind = 'card_sale')::numeric,
         o.platform_fee::numeric, p.created_at
  FROM public.order_payments p
  JOIN public.orders o ON o.id = p.order_id
  LEFT JOIN public.businesses b ON b.id = o.business_id
  ORDER BY p.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

REVOKE ALL ON FUNCTION public.app_admin_card_payments(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_card_payments(integer, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
