-- Volver a enlazar a un trabajador (22700). No deja datos (ROLLBACK). Base local:
--   docker cp supabase supabase_db_coco-app:/tmp/sb && docker exec supabase_db_coco-app psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/sb/tests/staff_relink.sql
BEGIN;
DO $$
DECLARE
  owner uuid := gen_random_uuid();
  worker uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  biz uuid := gen_random_uuid();
  link uuid;
  res jsonb;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    (owner, 'dueno-relink@prueba.local', '{"role":"client","name":"Dueña"}'),
    (worker, 'emp-relink@prueba.local', '{"role":"business","name":"x","device":true}'),
    (other, 'otro-relink@prueba.local', '{"role":"client","name":"Otro"}');
  INSERT INTO public.businesses (id, "ownerId", name, address, phone, status, "isOpen", fulfillment_modes, max_staff)
  VALUES (biz, owner, 'Prueba', 'Calle 1', '3190000000', 'active', true, ARRAY['pickup'], 1);

  -- Alta normal.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  res := public.staff_invite_create(biz, 'Lupita', '{"orders_view": true}');
  ASSERT public.staff_invite_claim(res->>'code', '1.1.1.1')->>'user_id' IS NULL, 'un alta no trae cuenta';
  PERFORM public.staff_invite_finish(res->>'code', worker, 'Teléfono viejo');
  SELECT id INTO link FROM public.business_staff WHERE business_id = biz AND user_id = worker;
  INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES (gen_random_uuid(), worker, now(), now());

  -- Solo el dueño saca el código de vuelta.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM public.staff_invite_relink(link);
    RAISE EXCEPTION 'otro pudo sacar el código';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'Trabajador no encontrado', SQLERRM;
  END;

  -- Con el equipo lleno (max_staff = 1) se puede igual, y conserva al trabajador.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  res := public.staff_invite_relink(link);
  ASSERT public.staff_invite_claim(res->>'code', '1.1.1.1')->>'user_id' = worker::text, 'trae la cuenta';
  BEGIN
    PERFORM public.staff_invite_finish(res->>'code', other, 'Intruso');
    RAISE EXCEPTION 'aceptó otra cuenta';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'La invitación ya no existe', SQLERRM;
  END;
  PERFORM public.staff_invite_finish(res->>'code', worker, 'Teléfono nuevo');
  ASSERT (SELECT id FROM public.business_staff WHERE business_id = biz AND user_id = worker) = link, 'mismo trabajador';
  ASSERT (SELECT permissions ? 'orders_view' FROM public.business_staff WHERE id = link), 'mismos permisos';
  ASSERT (SELECT device FROM public.staff_devices WHERE user_id = worker) = 'Teléfono nuevo', 'aparato nuevo';
  ASSERT NOT EXISTS (SELECT 1 FROM auth.sessions WHERE user_id = worker), 'el aparato anterior queda fuera';
  ASSERT NOT EXISTS (SELECT 1 FROM public.staff_invites WHERE business_id = biz), 'código de un solo uso';

  -- Quitado, ya no se puede.
  DELETE FROM public.business_staff WHERE id = link;
  BEGIN
    PERFORM public.staff_invite_relink(link);
    RAISE EXCEPTION 'enlazó a alguien quitado';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'Trabajador no encontrado', SQLERRM;
  END;
END $$;
ROLLBACK;
