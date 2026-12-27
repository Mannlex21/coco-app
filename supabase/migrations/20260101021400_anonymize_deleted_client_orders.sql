-- Al eliminar la cuenta, sus pedidos se conservan sin nombre, teléfono ni dirección (así lo dice el aviso de privacidad).
-- No toca las cuentas eliminadas antes de esta migración. Sirve con las apps ya publicadas.
-- Reversible solo hacia adelante: los datos borrados no se recuperan.

CREATE OR REPLACE FUNCTION public.anonymize_client_orders(p_user uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  claims text := coalesce(current_setting('request.jwt.claims', true), '');
  claim_sub text := coalesce(current_setting('request.jwt.claim.sub', true), '');
BEGIN
  -- Sin sesión las guardas de pedidos dejan pasar: es un cambio del sistema, no algo que el usuario escriba.
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Primero el pedido: en un mandado que sale de casa del cliente, el origen también es su dirección.
  UPDATE public.orders o SET
    client_name = 'Usuario eliminado', client_phone = NULL,
    delivery_address_text = 'Dirección eliminada', delivery_location = '{"lat":0,"lng":0}'::jsonb,
    delivery_reference = NULL, delivered_location = NULL, route_snapshot = NULL,
    pickup_address = CASE WHEN s.mine THEN 'Dirección eliminada' ELSE o.pickup_address END,
    pickup_location = CASE WHEN s.mine THEN NULL ELSE o.pickup_location END
  FROM (
    SELECT x.id, EXISTS (
      SELECT 1 FROM public.errand_stops e WHERE e.order_id = x.id AND e.place = 'client' AND e.address = x.pickup_address
    ) AS mine
    FROM public.orders x WHERE x.client_id = p_user
  ) s
  WHERE o.id = s.id;

  UPDATE public.errand_stops e SET address = 'Dirección eliminada', location = NULL
  FROM public.orders o WHERE o.id = e.order_id AND o.client_id = p_user AND e.place = 'client';

  PERFORM set_config('request.jwt.claims', claims, true);
  PERFORM set_config('request.jwt.claim.sub', claim_sub, true);
END $$;
REVOKE ALL ON FUNCTION public.anonymize_client_orders(uuid) FROM public, anon, authenticated;

DO $do$
DECLARE
  src text;
  out text;
BEGIN
  src := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  IF position('anonymize_client_orders' IN src) = 0 THEN
    out := replace(src, 'PERFORM set_config(''coco.business_admin'', ''off'', true);',
      'PERFORM public.anonymize_client_orders(uid);
  PERFORM set_config(''coco.business_admin'', ''off'', true);');
    IF out = src THEN RAISE EXCEPTION 'No se pudo ajustar delete_my_account'; END IF;
    EXECUTE out;
  END IF;

  -- La copia del recorrido lleva la casa del cliente: el sistema (sin sesión) puede borrarla, no cambiarla.
  src := pg_get_functiondef('public.orders_route_snapshot()'::regprocedure);
  IF position('NEW.route_snapshot IS NOT NULL' IN src) = 0 THEN
    out := replace(src, 'NEW.route_snapshot := OLD.route_snapshot;',
      'IF auth.uid() IS NOT NULL OR NEW.route_snapshot IS NOT NULL THEN
      NEW.route_snapshot := OLD.route_snapshot;
    END IF;');
    IF out = src THEN RAISE EXCEPTION 'No se pudo ajustar orders_route_snapshot'; END IF;
    EXECUTE out;
  END IF;
END $do$;
