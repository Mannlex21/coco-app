-- Mandados sin PIN por ahora.
-- Un mandado no tiene negocio que libere el PIN, y lo ideal es que el PIN lo reciba quien recibe el
-- mandado (el receptor), pero aun no hay servicio de mensajeria para enviarselo. Mientras tanto la
-- "Verificacion de PIN" de un mandado queda desactivada (app-client la muestra apagada y sin poder
-- cambiarse). Cuando exista el envio del PIN al receptor se vuelve a activar.
CREATE OR REPLACE FUNCTION public.orders_set_pin_required() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  NEW.pin_required := CASE WHEN NEW.business_id IS NULL THEN false
    ELSE coalesce((SELECT b.require_delivery_pin FROM public.businesses b WHERE b.id = NEW.business_id), true) END;
  NEW.pin_released_at := NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_set_pin_required() FROM PUBLIC, anon, authenticated;

-- Los mandados que siguen abiertos dejan de pedir PIN.
UPDATE public.orders SET pin_required = false
WHERE kind = 'errand' AND pin_required AND status NOT IN ('delivered', 'cancelled');

NOTIFY pgrst, 'reload schema';
