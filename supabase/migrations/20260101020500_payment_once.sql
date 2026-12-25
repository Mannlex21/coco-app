-- Si la red falla después de guardarse, quien administra vuelve a tocar: el mismo pago o ajuste no se anota dos veces.
-- El candado sobre el negocio evita que dos peticiones a la vez pasen la revisión.

CREATE OR REPLACE FUNCTION public.app_admin_register_payment(p_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.assert_admin();
  PERFORM 1 FROM public.businesses WHERE id = p_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.business_ledger l
             WHERE l.business_id = p_id AND l.kind = 'payment' AND l.note = 'Pago registrado'
               AND l.amount = -p_amount AND l.created_at > now() - interval '5 minutes') THEN
    RAISE EXCEPTION 'Ese pago ya quedó registrado. Si es otro del mismo monto, espera 5 minutos';
  END IF;
  PERFORM public.admin_register_business_payment(p_id, p_amount);
  PERFORM public.admin_log('business_payment', 'business', p_id::text, jsonb_build_object('amount', p_amount));
END $function$;

CREATE OR REPLACE FUNCTION public.app_admin_adjust_balance(p_business uuid, p_amount numeric, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.assert_admin();
  IF p_amount IS NULL OR p_amount = 0 OR p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Indica el monto y el motivo';
  END IF;
  PERFORM 1 FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.business_ledger l
             WHERE l.business_id = p_business AND l.kind = 'adjustment' AND l.note = p_note
               AND l.amount = p_amount AND l.created_at > now() - interval '5 minutes') THEN
    RAISE EXCEPTION 'Ese ajuste ya quedó registrado. Si es otro igual, cambia el motivo o espera 5 minutos';
  END IF;
  PERFORM public.ledger_add(p_business, NULL, 'adjustment', p_amount, p_note);
  PERFORM public.admin_log('balance_adjust', 'business', p_business::text, jsonb_build_object('amount', p_amount, 'note', p_note));
END $function$;
