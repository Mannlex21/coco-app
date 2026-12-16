-- Pagos del adeudo con Mercado Pago. Solo la funcion mp-webhook (service_role) los registra,
-- despues de consultar el pago en la API de Mercado Pago.

CREATE TABLE IF NOT EXISTS public.gateway_payments (
  payment_id  text PRIMARY KEY,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  driver_id   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz
);
ALTER TABLE public.gateway_payments ENABLE ROW LEVEL SECURITY; -- solo por funciones

-- p_reversed = devolucion o contracargo. Devuelve false si ese aviso ya estaba aplicado.
CREATE OR REPLACE FUNCTION public.billing_gateway_payment(
  p_payment_id text, p_business uuid, p_driver uuid, p_amount numeric, p_reversed boolean DEFAULT false
) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r public.gateway_payments;
BEGIN
  IF p_reversed THEN
    UPDATE public.gateway_payments SET reversed_at = now()
    WHERE payment_id = p_payment_id AND reversed_at IS NULL
    RETURNING * INTO r;
    IF NOT FOUND THEN
      RETURN false;
    END IF;
    IF r.business_id IS NOT NULL THEN
      PERFORM public.ledger_add(r.business_id, NULL, 'adjustment', r.amount, 'Pago devuelto por Mercado Pago');
    ELSIF r.driver_id IS NOT NULL THEN
      INSERT INTO public.driver_ledger (driver_id, kind, amount, note)
      VALUES (r.driver_id, 'adjustment', r.amount, 'Pago devuelto por Mercado Pago');
    END IF;
    RETURN true;
  END IF;

  IF (p_business IS NULL) = (p_driver IS NULL) THEN
    RAISE EXCEPTION 'Cuenta no encontrada';
  END IF;
  INSERT INTO public.gateway_payments (payment_id, business_id, driver_id, amount)
  VALUES (p_payment_id, p_business, p_driver, p_amount)
  ON CONFLICT (payment_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- El asiento dispara billing_settle: el corte se cierra y la cuenta se reactiva sola.
  IF p_business IS NOT NULL THEN
    PERFORM public.admin_register_business_payment(p_business, p_amount);
  ELSE
    INSERT INTO public.driver_ledger (driver_id, kind, amount, note)
    VALUES (p_driver, 'payment', -p_amount, 'Pago con Mercado Pago');
  END IF;
  PERFORM public.send_push(
    ARRAY[coalesce((SELECT b."ownerId" FROM public.businesses b WHERE b.id = p_business), p_driver)],
    'Pago recibido',
    'Registramos tu pago de $' || to_char(p_amount, 'FM999999990.00') || '.',
    jsonb_build_object('type', 'billing'));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.billing_gateway_payment(text, uuid, uuid, numeric, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_gateway_payment(text, uuid, uuid, numeric, boolean) TO service_role;
