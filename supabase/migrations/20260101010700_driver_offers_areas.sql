-- Ofertas de repartidor: antes de aceptar ve la dirección completa del negocio (donde recoge) y solo la zona del
-- cliente (colonia/localidad, municipio, estado) en delivery_area; calle y número se ven al aceptar.
-- En un mandado business_address trae solo la zona de recogida. Revertir: definición de 20260101009300.
DROP FUNCTION IF EXISTS public.driver_offers(uuid);

CREATE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, business_id uuid, created_at timestamp with time zone, updated_at timestamp with time zone, subtotal numeric, delivery_cost numeric, total numeric, business_name text, business_address text, business_phone text, business_logo_url text, business_location jsonb, delivery_distance_km numeric, offer_expires_at timestamp with time zone, items jsonb, kind text, errand_type text, errand_description text, errand_payment text, my_counteroffer numeric, min_vehicle text, driver_fee numeric, free_shipping boolean, delivery_area text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         coalesce(b.name, 'Mandado'), coalesce(b.address, public.zone_label(o.pickup_municipality_key), ''), coalesce(b.phone, ''), b."logoUrl", b.location,
         CASE WHEN o.kind = 'errand'
           THEN public.geo_distance_km(o.pickup_location, o.delivery_location)
           ELSE public.geo_distance_km(b.location, o.delivery_location) END,
         f.expires_at,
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
         ), '[]'::jsonb),
         o.kind, o.errand_type, o.errand_description, o.errand_payment,
         (SELECT c.amount FROM public.order_counteroffers c
           WHERE c.order_id = o.id AND c.driver_id = auth.uid() AND c.status = 'pending' AND c.expires_at > now()),
         o.min_vehicle,
         o.driver_fee, o.free_shipping,
         coalesce(nullif(concat_ws(', ',
                    nullif(ua.address_parts->>'locality', ''),
                    CASE WHEN ua.address_parts->>'zone' IS DISTINCT FROM ua.address_parts->>'locality'
                         THEN nullif(ua.address_parts->>'zone', '') END,
                    nullif(ua.address_parts->>'municipality', ''),
                    nullif(ua.address_parts->>'state', '')), ''),
                  public.zone_label(o.delivery_municipality_key), '')
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.user_addresses ua ON ua.id = o.address_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    -- L-70: en turno con su negocio no toma ofertas (accept_independent_order lo rechaza): se retiran al instante.
    AND NOT public.driver_on_shift(auth.uid())
    AND public.driver_vehicle_ok(auth.uid(), o.min_vehicle)
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$function$;

REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;
