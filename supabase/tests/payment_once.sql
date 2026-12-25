-- Un pago o ajuste de administración no se anota dos veces. No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/payment_once.sql
BEGIN;
DO $$
DECLARE
  b uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  refused boolean;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (b, 'b@prueba.local', '{"role":"business"}'), (a, 'a@prueba.local', '{}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status)
  VALUES (b, b, 'B', 'x', '7830000001', 'active');
  PERFORM public.ledger_add(b, NULL, 'platform_fee', 100, 'prueba');
  INSERT INTO public.user_roles (user_id, role) VALUES (a, 'admin') ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a)::text, true);

  PERFORM public.app_admin_register_payment(b, 40);
  refused := false;
  BEGIN
    PERFORM public.app_admin_register_payment(b, 40);
  EXCEPTION WHEN raise_exception THEN refused := true;
  END;
  ASSERT refused, 'el mismo pago entró dos veces';
  PERFORM public.app_admin_register_payment(b, 10);
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = 50, 'saldo tras los pagos';

  PERFORM public.app_admin_adjust_balance(b, -5, 'corrección');
  refused := false;
  BEGIN
    PERFORM public.app_admin_adjust_balance(b, -5, 'corrección');
  EXCEPTION WHEN raise_exception THEN refused := true;
  END;
  ASSERT refused, 'el mismo ajuste entró dos veces';
  PERFORM public.app_admin_adjust_balance(b, -5, 'otra corrección');
  ASSERT (SELECT "weeklyDebt" FROM public.businesses WHERE id = b) = 40, 'saldo tras los ajustes';
  RAISE NOTICE 'OK pagos una sola vez';
END $$;
ROLLBACK;
