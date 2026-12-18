-- Los mandados anteriores al cambio también muestran su recorrido (lugar → cliente).
INSERT INTO public.errand_stops (order_id, position, place, address, done_at)
SELECT o.id, v.pos, v.place, left(v.address, 300), CASE WHEN o.status = 'delivered' THEN o.delivered_at END
FROM public.orders o CROSS JOIN LATERAL (VALUES (1, 'place', o.pickup_address), (2, 'client', o.delivery_address_text)) AS v(pos, place, address)
WHERE o.kind = 'errand' AND coalesce(v.address, '') <> ''
  AND NOT EXISTS (SELECT 1 FROM public.errand_stops s WHERE s.order_id = o.id);
