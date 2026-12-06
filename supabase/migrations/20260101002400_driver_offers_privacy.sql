-- Ofertas sin datos del cliente.
-- Antes un repartidor al que se le ofrecia un pedido podia leerlo completo (telefono, direccion de
-- entrega, notas); solo la app lo ocultaba. Ahora orders solo es visible para su repartidor y las
-- ofertas se consultan con driver_offers(), que devuelve solo lo necesario para decidir:
-- negocio, tarifa de envio, montos y productos. Los datos del cliente se ven al aceptar.
--
-- Tambien: quien se pone En linea recibe las ofertas ya abiertas, no solo las de negocios con
-- asignacion automatica a independientes; una oferta abierta es cualquier pedido aceptado sin
-- repartidor que ya se haya ofrecido a alguien (automatica o con el boton del dueño).

DROP POLICY IF EXISTS orders_driver_select ON public.orders;
CREATE POLICY orders_driver_select ON public.orders FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

DROP FUNCTION IF EXISTS public.is_offered_to_me(uuid);

CREATE OR REPLACE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  business_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  subtotal numeric,
  delivery_cost numeric,
  total numeric,
  business_name text,
  business_address text,
  business_phone text,
  business_logo_url text,
  items jsonb
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         b.name, b.address, b.phone, b."logoUrl",
         coalesce((
           SELECT jsonb_agg(jsonb_build_object(
             'id', oi.id,
             'order_id', oi.order_id,
             'product_id', oi.product_id,
             'product_name', coalesce(oi.product_name, p.name),
             'quantity', oi.quantity,
             'price_at_order', oi.price_at_order,
             'selected_modifiers', oi.selected_modifiers
           ) ORDER BY oi.created_at)
           FROM public.order_items oi
           LEFT JOIN public.products p ON p.id = oi.product_id
           WHERE oi.order_id = o.id
         ), '[]'::jsonb)
  FROM public.orders o
  JOIN public.businesses b ON b.id = o.business_id
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND (p_order_id IS NULL OR o.id = p_order_id)
    AND EXISTS (
      SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id AND f.driver_id = auth.uid()
    )
  ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers (order_id, driver_id)
    SELECT o.id, NEW.driver_id
    FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL
      AND (
        b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_online_offers() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
