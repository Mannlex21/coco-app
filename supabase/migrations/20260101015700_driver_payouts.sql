-- Depósitos de Coco también a repartidores (saldo a favor = suma de driver_ledger < 0) y su cuenta bancaria.

CREATE TABLE IF NOT EXISTS public.driver_payment_info (
  driver_id      uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  bank_name      text CHECK (char_length(bank_name) <= 60),
  account_holder text CHECK (char_length(account_holder) <= 100),
  clabe          text CHECK (clabe ~ '^[0-9]{18}$'),
  notes          text CHECK (char_length(notes) <= 200),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.driver_payment_info ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS driver_payment_info_owner ON public.driver_payment_info;
CREATE POLICY driver_payment_info_owner ON public.driver_payment_info FOR ALL TO authenticated
  USING (driver_id = auth.uid()) WITH CHECK (driver_id = auth.uid());

ALTER TABLE public.driver_ledger DROP CONSTRAINT IF EXISTS driver_ledger_kind_check;
ALTER TABLE public.driver_ledger ADD CONSTRAINT driver_ledger_kind_check
  CHECK (kind IN ('platform_fee', 'payment', 'charge', 'adjustment', 'payout'));

DROP FUNCTION IF EXISTS public.app_admin_payouts();
DROP FUNCTION IF EXISTS public.app_admin_register_payout(uuid, numeric, text);

CREATE FUNCTION public.app_admin_payouts()
  RETURNS TABLE (id uuid, is_driver boolean, name text, amount numeric, bank_name text, account_holder text, clabe text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT b.id, false, b.name::text, -b."weeklyDebt", i.bank_name::text, i.account_holder::text, i.clabe::text
  FROM public.businesses b
  LEFT JOIN public.business_payment_info i ON i.business_id = b.id
  WHERE b."weeklyDebt" < 0
  UNION ALL
  SELECT u.id, true, u.name::text, -l.total, i.bank_name::text, i.account_holder::text, i.clabe::text
  FROM (SELECT d.driver_id, sum(d.amount) AS total FROM public.driver_ledger d GROUP BY d.driver_id) l
  JOIN public.users u ON u.id = l.driver_id
  LEFT JOIN public.driver_payment_info i ON i.driver_id = u.id
  WHERE l.total < 0
  ORDER BY 4 DESC;
END $$;

CREATE FUNCTION public.app_admin_register_payout(p_id uuid, p_is_driver boolean, p_amount numeric, p_reference text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  debt numeric;
  recipient uuid;
  ref text := left(btrim(coalesce(p_reference, '')), 60);
  memo text;
BEGIN
  PERFORM public.assert_admin();
  IF char_length(ref) < 4 THEN
    RAISE EXCEPTION 'Escribe la referencia o clave de rastreo de la transferencia';
  END IF;
  memo := 'Referencia ' || ref;
  -- El candado evita que dos registros a la vez depositen de más.
  IF p_is_driver THEN
    SELECT u.id INTO recipient FROM public.users u WHERE u.id = p_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Repartidor no encontrado';
    END IF;
    debt := public.billing_balance(NULL, p_id);
  ELSE
    SELECT b."weeklyDebt", b."ownerId" INTO debt, recipient FROM public.businesses b WHERE b.id = p_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Negocio no encontrado';
    END IF;
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) OR p_amount > -coalesce(debt, 0) THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0 y no pasar del saldo a favor';
  END IF;
  IF p_is_driver THEN
    IF EXISTS (SELECT 1 FROM public.driver_ledger l WHERE l.driver_id = p_id AND l.kind = 'payout' AND l.note = memo) THEN
      RAISE EXCEPTION 'Ya hay un depósito registrado con esa referencia';
    END IF;
    INSERT INTO public.driver_ledger (driver_id, kind, amount, note) VALUES (p_id, 'payout', p_amount, memo);
  ELSE
    IF EXISTS (SELECT 1 FROM public.business_ledger l WHERE l.business_id = p_id AND l.kind = 'payout' AND l.note = memo) THEN
      RAISE EXCEPTION 'Ya hay un depósito registrado con esa referencia';
    END IF;
    PERFORM public.ledger_add(p_id, NULL, 'payout', p_amount, memo);
  END IF;
  PERFORM public.send_push(ARRAY[recipient], 'Coco te depositó',
    'Registramos un depósito de $' || to_char(p_amount, 'FM999999990.00') || '. ' || memo || '.',
    jsonb_build_object('type', 'billing'));
  PERFORM public.admin_log('payout', CASE WHEN p_is_driver THEN 'driver' ELSE 'business' END, p_id::text,
    jsonb_build_object('amount', p_amount, 'reference', ref));
END $$;

REVOKE ALL ON FUNCTION public.app_admin_payouts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_register_payout(uuid, boolean, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_payouts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_register_payout(uuid, boolean, numeric, text) TO authenticated;

-- Eliminar cuenta también borra la cuenta bancaria del repartidor (la fila de users puede conservarse anonimizada).
CREATE OR REPLACE FUNCTION public.delete_my_account() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  keep_auth boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.status IN ('pending', 'accepted', 'assigned', 'in_transit')
      AND (o.client_id = uid OR o.driver_id = uid
           OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid))
  ) THEN
    RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid AND coalesce("weeklyDebt", 0) > 0) THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);

  -- Negocios: sin pedidos se borran; con pedidos se desactivan y se despersonalizan.
  DELETE FROM public.products
  WHERE business_id IN (
    SELECT b.id FROM public.businesses b
    WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id));
  DELETE FROM public.businesses b
  WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id);
  UPDATE public.businesses
  SET status = 'inactive', "isOpen" = false, "autoSchedule" = false,
      "autoAssignDrivers" = false, "autoAssignIndependents" = false,
      phone = '', description = NULL, "logoUrl" = NULL, "coverUrl" = NULL
  WHERE "ownerId" = uid;

  -- Datos propios de la cuenta
  DELETE FROM public.push_tokens WHERE user_id = uid;
  DELETE FROM public.user_addresses WHERE user_id = uid;
  DELETE FROM public.business_drivers WHERE driver_id = uid;
  DELETE FROM public.driver_link_codes WHERE driver_id = uid;
  DELETE FROM public.driver_availability WHERE driver_id = uid;
  DELETE FROM public.driver_vehicles WHERE driver_id = uid;
  DELETE FROM public.driver_payment_info WHERE driver_id = uid;
  DELETE FROM public.order_offers WHERE driver_id = uid;
  DELETE FROM public.code_redeem_attempts WHERE user_id = uid;

  keep_auth := EXISTS (SELECT 1 FROM public.orders WHERE client_id = uid OR driver_id = uid)
            OR EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid);

  IF keep_auth THEN
    UPDATE public.users
    SET name = 'Usuario eliminado', phone = NULL, email = NULL, avatar_url = NULL, fcm_token = NULL,
        last_active_business_id = NULL, status = 'suspended',
        notification_prefs = '{}'::jsonb, updated_at = now()
    WHERE id = uid;
    DELETE FROM auth.identities WHERE user_id = uid;
    DELETE FROM auth.sessions WHERE user_id = uid;
    UPDATE auth.users
    SET email = 'eliminado-' || uid || '@eliminado.invalid', phone = NULL,
        encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
        banned_until = 'infinity', updated_at = now()
    WHERE id = uid;
  ELSE
    DELETE FROM public.users WHERE id = uid;
    DELETE FROM auth.users WHERE id = uid;
  END IF;

  PERFORM set_config('coco.business_admin', 'off', true);
END $$;

NOTIFY pgrst, 'reload schema';
