-- Buscador de admin en las dos listas que llegan por páginas: registro de actividad y pagos con tarjeta.
-- Los parámetros nuevos tienen valor por omisión: las apps ya instaladas siguen llamando igual.
DROP FUNCTION IF EXISTS public.app_admin_audit(integer, integer);
CREATE FUNCTION public.app_admin_audit(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0,
                                       p_search text DEFAULT NULL, p_actions text[] DEFAULT NULL)
  RETURNS TABLE (id uuid, admin_name text, action text, target_type text, target_id text, detail jsonb, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT l.id, coalesce(u.name, u.email, 'Administrador')::text, l.action, l.target_type, l.target_id, l.detail, l.created_at
  FROM public.admin_audit_log l LEFT JOIN public.users u ON u.id = l.admin_id
  WHERE p_search IS NULL OR btrim(p_search) = ''
     -- El nombre en español de la acción solo lo sabe la app: manda las claves que coinciden.
     OR l.action = ANY(p_actions)
     OR coalesce(u.name, u.email, 'Administrador') ILIKE '%' || btrim(p_search) || '%'
     OR l.target_id ILIKE '%' || btrim(p_search) || '%'
     OR l.detail::text ILIKE '%' || btrim(p_search) || '%'
  ORDER BY l.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

REVOKE ALL ON FUNCTION public.app_admin_audit(integer, integer, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_audit(integer, integer, text, text[]) TO authenticated;

DROP FUNCTION IF EXISTS public.app_admin_card_payments(integer, integer);
CREATE FUNCTION public.app_admin_card_payments(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_search text DEFAULT NULL)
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
  WHERE p_search IS NULL OR btrim(p_search) = ''
     OR coalesce(b.name, 'Mandado') ILIKE '%' || btrim(p_search) || '%'
     OR o.client_name ILIKE '%' || btrim(p_search) || '%'
     OR o.id::text ILIKE btrim(p_search) || '%'
     OR p.mp_payment_id ILIKE btrim(p_search) || '%'
  ORDER BY p.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;

REVOKE ALL ON FUNCTION public.app_admin_card_payments(integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_card_payments(integer, integer, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
