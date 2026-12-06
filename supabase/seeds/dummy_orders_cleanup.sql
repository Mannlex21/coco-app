-- Elimina TODO lo creado por dummy_orders_taqueria.sql (pedidos, clientes y repartidores ficticios).
DO $$
DECLARE
    v_fake UUID[] := ARRAY[
        'c0c00000-0000-4000-8000-000000000001','c0c00000-0000-4000-8000-000000000002',
        'c0c00000-0000-4000-8000-000000000003','c0c00000-0000-4000-8000-000000000004',
        'c0c00000-0000-4000-8000-000000000005',
        'd0d00000-0000-4000-8000-000000000001','d0d00000-0000-4000-8000-000000000002'
    ]::UUID[];
BEGIN
    DELETE FROM public.orders WHERE client_id = ANY (v_fake) OR driver_id = ANY (v_fake);
    UPDATE public.businesses
    SET "ownDriverIds" = ARRAY(SELECT x FROM unnest("ownDriverIds") AS x WHERE x::uuid <> ALL (v_fake))
    WHERE "ownDriverIds" && (SELECT array_agg(f::text) FROM unnest(v_fake) AS f);
    DELETE FROM public.users WHERE id = ANY (v_fake);
    DELETE FROM auth.users WHERE id = ANY (v_fake);
END $$;
