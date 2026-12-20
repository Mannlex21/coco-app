-- El PIN de entrega es obligatorio en los pedidos a domicilio nuevos: es la prueba de entrega ante un contracargo.
-- El negocio sigue pudiendo liberarlo pedido por pedido. Los mandados siguen sin PIN.
-- businesses.require_delivery_pin queda sin uso (las apps instaladas todavia la escriben).
CREATE OR REPLACE FUNCTION public.orders_set_pin_required() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  NEW.pin_required := NEW.business_id IS NOT NULL;
  NEW.pin_released_at := NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_pin_required() FROM PUBLIC, anon, authenticated;

UPDATE public.businesses SET require_delivery_pin = true WHERE NOT require_delivery_pin;
