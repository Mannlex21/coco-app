-- Ajustes del pago con tarjeta en pedidos.

-- El repartidor independiente recibe su tarifa completa (incluido lo que el negocio puso de más).
DO $do$
DECLARE
  fn record;
  src text;
BEGIN
  FOR fn IN SELECT * FROM (VALUES
    ('orders_card_settle', 'greatest(NEW.driver_fee - NEW.driver_fee_extra, 0)', 'greatest(NEW.driver_fee, 0)'),
    -- Sin pagar no vence como «el negocio no respondió» (lo cancela expire_unpaid_card_orders) ni se le recuerda.
    ('expire_pending_orders', 'WHERE status = ''pending''',
      'WHERE (payment_method = ''cash'' OR card_paid_at IS NOT NULL) AND status = ''pending'''),
    ('remind_expiring_orders', 'o.expires_at > now()',
      '(o.payment_method = ''cash'' OR o.card_paid_at IS NOT NULL) AND o.expires_at > now()')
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

-- Un encargo pagado con tarjeta ya está cubierto: no lleva anticipo aparte.
CREATE OR REPLACE FUNCTION public.orders_card_no_deposit() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  NEW.deposit_amount := 0;
  NEW.deposit_due_at := NULL;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_zz_card_no_deposit ON public.orders;
CREATE TRIGGER orders_zz_card_no_deposit BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card' AND NEW.deposit_amount > 0)
  EXECUTE FUNCTION public.orders_card_no_deposit();

-- Lo pagado con tarjeta no pasa por el cobro ni la entrega de efectivo.
CREATE OR REPLACE FUNCTION public.orders_card_no_cash() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  RAISE EXCEPTION 'Este pedido se pagó con tarjeta: no hay efectivo que entregar';
END $$;
DROP TRIGGER IF EXISTS orders_00_card_no_cash ON public.orders;
CREATE TRIGGER orders_00_card_no_cash BEFORE UPDATE OF cash_handed_at, cash_confirmed_at, cash_report_open_at ON public.orders
  FOR EACH ROW WHEN (NEW.payment_method = 'card'
                     AND (NEW.cash_handed_at IS NOT NULL OR NEW.cash_confirmed_at IS NOT NULL OR NEW.cash_report_open_at IS NOT NULL))
  EXECUTE FUNCTION public.orders_card_no_cash();

-- Ya cobrado, el pedido no admite más artículos.
CREATE OR REPLACE FUNCTION public.order_items_card_locked() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.payment_method = 'card' AND o.card_paid_at IS NOT NULL) THEN
    RAISE EXCEPTION 'El pedido ya está pagado y no se puede cambiar';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_items_00_card_locked ON public.order_items;
CREATE TRIGGER order_items_00_card_locked BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_card_locked();
REVOKE ALL ON FUNCTION public.order_items_card_locked() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
