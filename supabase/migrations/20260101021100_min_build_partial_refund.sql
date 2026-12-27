-- ---------- Versión mínima de las apps ----------
-- La app pide actualizar si su compilación es menor. 0 = no pide.
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value)
SELECT 'min_build_' || os.id || '_' || app.id, 0,
       'Las instalaciones con una compilación menor piden actualizar. Es el último número de «Versión 1.0.N» en el perfil. 0 = no pedir.',
       app.name || ' (' || os.name || ')', 'int', 0, 100000
FROM (VALUES ('client', 'Cliente'), ('business', 'Negocios'), ('driver', 'Repartidor')) AS app(id, name),
     (VALUES ('android', 'Android'), ('ios', 'iPhone')) AS os(id, name)
ON CONFLICT (key) DO NOTHING;

-- ---------- Devolución parcial hecha desde Mercado Pago ----------
-- El pago sigue «approved», así que order_payments_external_refund no la ve. El webhook anota lo devuelto.
ALTER TABLE public.order_payments ADD COLUMN refunded_amount numeric NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0);

CREATE FUNCTION public.order_payments_partial_refund() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.notify_admins('admin_report', 'Devolución parcial fuera de la app',
    'Se han devuelto $' || to_char(NEW.refunded_amount, 'FM999999990.00') || ' de $' || to_char(NEW.amount, 'FM999999990.00')
      || ' del pedido #' || upper(left(NEW.order_id::text, 6)) || '. Ajusta el saldo del negocio.');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.order_payments_partial_refund() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER order_payments_partial_refund AFTER UPDATE OF refunded_amount ON public.order_payments
  FOR EACH ROW WHEN (NEW.status = 'approved' AND NEW.refunded_amount > OLD.refunded_amount)
  EXECUTE FUNCTION public.order_payments_partial_refund();
