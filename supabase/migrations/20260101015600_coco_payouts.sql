-- Depósitos de Coco a un negocio con saldo a favor (weeklyDebt < 0). El dinero se transfiere
-- fuera de la app; aquí solo se registra, con la referencia de la transferencia.

ALTER TABLE public.business_ledger DROP CONSTRAINT IF EXISTS business_ledger_kind_check;
ALTER TABLE public.business_ledger ADD CONSTRAINT business_ledger_kind_check
  CHECK (kind IN ('platform_fee', 'free_shipping_credit', 'payment', 'charge', 'adjustment', 'payout'));

CREATE OR REPLACE FUNCTION public.app_admin_payouts()
  RETURNS TABLE (business_id uuid, name text, amount numeric, bank_name text, account_holder text, clabe text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT b.id, b.name::text, -b."weeklyDebt", i.bank_name::text, i.account_holder::text, i.clabe::text
  FROM public.businesses b
  LEFT JOIN public.business_payment_info i ON i.business_id = b.id
  WHERE b."weeklyDebt" < 0
  ORDER BY b."weeklyDebt";
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_register_payout(p_business uuid, p_amount numeric, p_reference text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  debt numeric;
  owner_id uuid;
  ref text := left(btrim(coalesce(p_reference, '')), 60);
  memo text;
BEGIN
  PERFORM public.assert_admin();
  IF char_length(ref) < 4 THEN
    RAISE EXCEPTION 'Escribe la referencia o clave de rastreo de la transferencia';
  END IF;
  -- El candado del negocio evita que dos registros a la vez depositen de más.
  SELECT b."weeklyDebt", b."ownerId" INTO debt, owner_id
  FROM public.businesses b WHERE b.id = p_business FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) OR p_amount > -coalesce(debt, 0) THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0 y no pasar del saldo a favor';
  END IF;
  memo := 'Referencia ' || ref;
  IF EXISTS (SELECT 1 FROM public.business_ledger l
             WHERE l.business_id = p_business AND l.kind = 'payout' AND l.note = memo) THEN
    RAISE EXCEPTION 'Ya hay un depósito registrado con esa referencia';
  END IF;
  PERFORM public.ledger_add(p_business, NULL, 'payout', p_amount, memo);
  PERFORM public.send_push(ARRAY[owner_id], 'Coco te depositó',
    'Registramos un depósito de $' || to_char(p_amount, 'FM999999990.00') || '. ' || memo || '.',
    jsonb_build_object('type', 'billing'));
  PERFORM public.admin_log('payout', 'business', p_business::text,
    jsonb_build_object('amount', p_amount, 'reference', ref));
END $$;

REVOKE ALL ON FUNCTION public.app_admin_payouts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_register_payout(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_payouts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_register_payout(uuid, numeric, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
