-- Buscador: lo que contiene lo escrito manda y «pizz» no trae todo lo que empieza con «pi». No deja datos.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid(); cli uuid := gen_random_uuid();
  pizza uuid := gen_random_uuid(); paint uuid := gen_random_uuid(); found uuid[];
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, cli]) x;
  CREATE OR REPLACE FUNCTION public.client_directory() RETURNS SETOF public.businesses
    LANGUAGE sql STABLE AS 'SELECT * FROM public.businesses WHERE name LIKE ''Zq %''';
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen") VALUES
    (pizza, own, 'Zq Pizzería', 'Calle 1', '7830000000', 'active', true),
    (paint, own, 'Zq Pieles y piezas', 'Calle 2', '7830000000', 'active', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cli)::text, true);

  SELECT array_agg(business_id) INTO found FROM public.search_businesses_and_products('pizz');
  ASSERT found = ARRAY[pizza], 'pizz trae de más';
  -- Errores de dedo: sin nada que lo contenga, vale el parecido.
  SELECT array_agg(business_id) INTO found FROM public.search_businesses_and_products('pizeria');
  ASSERT pizza = ANY (found), 'no tolera el error de dedo';
  RAISE NOTICE 'OK buscador';
END $$;
ROLLBACK;
