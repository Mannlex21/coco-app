-- Forma de pago de pedidos, citas y mandados. Por ahora solo efectivo: 'card' se rechaza hasta que se pueda cobrar.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cash'
  CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cash', 'card'));

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('pay_order_cash', 1, 'Apagado: no se pueden hacer pedidos nuevos en efectivo', 'Efectivo en pedidos', 'bool', 0, 1),
  ('pay_service_cash', 1, 'Apagado: no se pueden agendar citas nuevas en efectivo', 'Efectivo en citas', 'bool', 0, 1),
  ('pay_errand_cash', 1, 'Apagado: no se pueden pedir mandados nuevos en efectivo', 'Efectivo en mandados', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.orders_payment_method() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  type text := CASE WHEN NEW.kind <> 'business' THEN 'errand' WHEN NEW.fulfillment = 'service' THEN 'service' ELSE 'order' END;
BEGIN
  IF NEW.payment_method = 'card' THEN
    RAISE EXCEPTION 'El pago con tarjeta todavía no está disponible';
  END IF;
  IF public.platform_setting('pay_' || type || '_cash') = 0 THEN
    RAISE EXCEPTION 'Por ahora no se aceptan pagos en efectivo';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_payment_method() FROM PUBLIC, anon, authenticated;

-- «00»: los disparadores corren en orden alfabético; este rechaza antes de calcular nada.
DROP TRIGGER IF EXISTS orders_00_payment_method ON public.orders;
CREATE TRIGGER orders_00_payment_method BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_payment_method();

-- La forma de pago no se cambia después de crear el pedido.
CREATE OR REPLACE FUNCTION public.orders_payment_method_fixed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  RAISE EXCEPTION 'La forma de pago no se puede cambiar';
END $$;
DROP TRIGGER IF EXISTS orders_00_payment_method_fixed ON public.orders;
CREATE TRIGGER orders_00_payment_method_fixed BEFORE UPDATE OF payment_method ON public.orders
  FOR EACH ROW WHEN (OLD.payment_method IS DISTINCT FROM NEW.payment_method)
  EXECUTE FUNCTION public.orders_payment_method_fixed();

NOTIFY pgrst, 'reload schema';
