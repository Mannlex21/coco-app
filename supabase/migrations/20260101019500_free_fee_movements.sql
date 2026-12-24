-- Los pedidos y citas que no pagaron comision (gratis del mes, apertura o promocion) tambien salen en los
-- movimientos del negocio, en $0. Las comisiones de citas ahora guardan su pedido, igual que las de pedidos.

CREATE OR REPLACE FUNCTION public.ledger_free(p_business uuid, p_order uuid, p_subtotal numeric, p_at timestamptz DEFAULT now())
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  used_at timestamptz;
  account uuid;
  n integer;
  reason text := 'Promoción o periodo sin comisión';
BEGIN
  IF EXISTS (SELECT 1 FROM public.business_ledger WHERE order_id = p_order AND kind = 'platform_fee') THEN
    RETURN;
  END IF;
  SELECT u.created_at, u.account_id INTO used_at, account
  FROM public.fee_free_uses u WHERE u.order_id = p_order AND NOT u.is_driver LIMIT 1;
  IF FOUND THEN
    SELECT count(*) INTO n FROM public.fee_free_uses u
    WHERE u.account_id = account AND NOT u.is_driver AND u.created_at <= used_at
      AND u.created_at >= date_trunc('month', used_at AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City';
    reason := format('Gratis del mes (%s de %s)', n, public.platform_setting('fee_free_orders')::int);
  END IF;
  INSERT INTO public.business_ledger (business_id, order_id, kind, amount, balance_after, note, created_at)
  SELECT b.id, p_order, 'platform_fee', 0,
    -- El saldo de ese momento (el actual si es de ahora).
    coalesce((SELECT l.balance_after FROM public.business_ledger l
              WHERE l.business_id = b.id AND l.created_at <= p_at ORDER BY l.created_at DESC LIMIT 1), 0),
    reason || coalesce(' · Cuota normal $' || to_char(public.business_fee(p_subtotal), 'FM999990.00'), ''),
    p_at
  FROM public.businesses b WHERE b.id = p_business;
END $$;
REVOKE ALL ON FUNCTION public.ledger_free(uuid, uuid, numeric, timestamptz) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  fn record;
  src text;
BEGIN
  FOR fn IN SELECT * FROM (VALUES
    ('orders_settle_delivered', 'NEW.platform_fee := fee;',
     'NEW.platform_fee := fee;
  IF fee = 0 THEN PERFORM public.ledger_free(NEW.business_id, NEW.id, NEW.subtotal); END IF;'),
    -- NULL = no habia cobro; 0 = lo habia y salio gratis.
    ('orders_service_commission', 'fee numeric := 0;', 'fee numeric;'),
    ('orders_service_commission', 'IF fee > 0 AND NEW.fulfillment = ''service'' THEN',
     'IF fee = 0 AND NEW.fulfillment = ''service'' THEN PERFORM public.ledger_free(NEW.business_id, NEW.id, NEW.subtotal); END IF;
  IF fee > 0 AND NEW.fulfillment = ''service'' THEN'),
    ('orders_service_commission',
     'UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + fee WHERE id = NEW.business_id;',
     'PERFORM public.ledger_add(NEW.business_id, NEW.id, ''platform_fee'', fee, ''Cuota por cita'');')
  ) AS t(name, old, new)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT src
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = fn.name;
    IF position(fn.old IN src) = 0 THEN
      RAISE EXCEPTION 'No se pudo ajustar %', fn.name;
    END IF;
    EXECUTE replace(src, fn.old, fn.new);
  END LOOP;
END $do$;

-- Los que ya salieron gratis: entregados sin comision y los que usaron uno del mes.
SELECT public.ledger_free(o.business_id, o.id, o.subtotal, coalesce(o.delivered_at, u.created_at, o.updated_at))
FROM public.orders o
LEFT JOIN public.fee_free_uses u ON u.order_id = o.id AND NOT u.is_driver
WHERE o.business_id IS NOT NULL AND coalesce(o.platform_fee, 0) = 0
  AND (u.id IS NOT NULL OR o.status = 'delivered')
ORDER BY coalesce(o.delivered_at, u.created_at, o.updated_at);

NOTIFY pgrst, 'reload schema';
