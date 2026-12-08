-- Pedido sin articulos creado por una falla al insertar los articulos.
-- El cliente crea el pedido y luego sus articulos; si el segundo paso falla (extras invalidos, pedido
-- minimo, producto agotado) el pedido quedaba pendiente hasta vencer. Ahora la app lo descarta al
-- fallar. Solo el cliente dueño, solo pedidos pendientes de negocio y solo si no tienen articulos.
CREATE OR REPLACE FUNCTION public.discard_empty_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  DELETE FROM public.orders o
  WHERE o.id = p_order_id AND o.client_id = auth.uid() AND o.status = 'pending' AND o.kind = 'business'
    AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = o.id);
END $$;
REVOKE ALL ON FUNCTION public.discard_empty_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discard_empty_order(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
