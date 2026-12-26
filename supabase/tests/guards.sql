-- El dueño no toca sus faltas en citas ni enlaza en su catálogo cosas de otro negocio.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid(); other uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  pa uuid; pa2 uuid; pb uuid; ga uuid; gb uuid; oa uuid; ob uuid; cg uuid;
  since timestamptz; stmt text;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT x, x || '@t.test', '{"name":"Prueba"}' FROM unnest(ARRAY[own, other]) x;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, service_strikes_from)
  VALUES (a, own, 'A', 'Calle 1', '7830000000', '2099-01-01');
  BEGIN
    UPDATE public.businesses SET service_strikes_from = now() WHERE id = a;
    ASSERT false, 'el dueño movió sus faltas';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;
  SELECT service_strikes_from INTO since FROM public.businesses WHERE id = a;
  ASSERT since IS NULL, 'al crear el negocio se fijó la fecha de faltas';

  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.businesses (id, "ownerId", name, address, phone) VALUES (b, other, 'B', 'Calle 2', '7830000001');
  INSERT INTO public.products (business_id, name, price) VALUES (a, 'A1', 10) RETURNING id INTO pa;
  INSERT INTO public.products (business_id, name, price) VALUES (a, 'A2', 10) RETURNING id INTO pa2;
  INSERT INTO public.products (business_id, name, price) VALUES (b, 'B1', 10) RETURNING id INTO pb;
  INSERT INTO public.modifier_groups (business_id, name) VALUES (a, 'GA') RETURNING id INTO ga;
  INSERT INTO public.modifier_groups (business_id, name) VALUES (b, 'GB') RETURNING id INTO gb;
  INSERT INTO public.modifier_options (business_id, name) VALUES (a, 'OA') RETURNING id INTO oa;
  INSERT INTO public.modifier_options (business_id, name) VALUES (b, 'OB') RETURNING id INTO ob;
  INSERT INTO public.product_cross_sell_groups (origin_product_id, name) VALUES (pa, 'Con') RETURNING id INTO cg;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', own)::text, true);
  SET LOCAL ROLE authenticated;
  -- Lo propio sí se enlaza.
  INSERT INTO public.product_modifiers (product_id, modifier_group_id) VALUES (pa, ga);
  INSERT INTO public.modifier_group_options (group_id, option_id) VALUES (ga, oa);
  INSERT INTO public.product_cross_sell_items (group_id, suggested_product_id) VALUES (cg, pa2);
  FOREACH stmt IN ARRAY ARRAY[
    format('INSERT INTO public.product_modifiers (product_id, modifier_group_id) VALUES (%L, %L)', pa, gb),
    format('INSERT INTO public.modifier_group_options (group_id, option_id) VALUES (%L, %L)', ga, ob),
    format('INSERT INTO public.product_cross_sell_items (group_id, suggested_product_id) VALUES (%L, %L)', cg, pb)
  ] LOOP
    BEGIN
      EXECUTE stmt;
      ASSERT false, 'se enlazó algo de otro negocio: ' || stmt;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  RESET ROLE;
  ASSERT (SELECT file_size_limit = 2097152 AND cardinality(allowed_mime_types) = 3 FROM storage.buckets WHERE id = 'coco-media'),
    'las fotos públicas quedaron sin límite';
  RAISE NOTICE 'OK guardas';
END $$;
ROLLBACK;
