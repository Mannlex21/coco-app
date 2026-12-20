-- La oferta dice cómo paga el cliente: con tarjeta el repartidor no cobra nada.
DO $do$
DECLARE
  src text;
  old_type text := 'delivery_area text)';
  old_expr text := 'public.zone_label(o.delivery_municipality_key), '''')';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT src
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'driver_offers';
  IF position(old_type IN src) = 0 OR position(old_expr IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar driver_offers';
  END IF;
  DROP FUNCTION public.driver_offers(uuid);
  EXECUTE replace(replace(src, old_type, 'delivery_area text, payment_method text)'), old_expr, old_expr || ', o.payment_method');
END $do$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
