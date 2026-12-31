-- Cada cuenta registra hasta 2 negocios; el SQL directo (sin usuario) no tiene tope.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (own, own || '@t.test', '{"name":"Prueba"}');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Uno', 'Calle 1', '7830000000');
  INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Dos', 'Calle 1', '7830000000');
  BEGIN
    INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Tres', 'Calle 1', '7830000000');
    ASSERT false, 'registró un tercer negocio';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'Tu cuenta admite hasta 2 negocios', SQLERRM;
  END;
  -- Con una excepción en business_limits sí entra el tercero.
  INSERT INTO public.business_limits (user_id, max_businesses) VALUES (own, 3);
  INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Tres', 'Calle 1', '7830000000');
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Cuatro', 'Calle 1', '7830000000');
END $$;
ROLLBACK;
