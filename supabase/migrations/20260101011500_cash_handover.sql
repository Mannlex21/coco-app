-- Rendicion del efectivo: un pedido en efectivo con repartidor independiente termina para el cliente al entregar,
-- pero el repartidor aun debe llevarle al negocio lo cobrado menos su tarifa (total - driver_fee). Eso NO es un estado
-- del pedido (sigue "delivered"): se lleva aparte con dos marcas.
--   cash_handed_at     el repartidor dice que ya entrego el efectivo
--   cash_confirmed_at  el negocio confirma que lo recibio (cierra la rendicion)
-- Solo aplica a pedidos de negocio, a domicilio, con repartidor independiente y efectivo por entregar (> 0).

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cash_handed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cash_confirmed_at timestamptz;

-- Lo entregado antes de esta migracion no queda como pendiente.
UPDATE public.orders SET cash_confirmed_at = coalesce(delivered_at, updated_at)
WHERE status = 'delivered' AND driver_type = 'independent' AND cash_confirmed_at IS NULL;

CREATE INDEX IF NOT EXISTS orders_cash_pending_driver_idx ON public.orders (driver_id)
  WHERE cash_confirmed_at IS NULL AND status = 'delivered' AND driver_type = 'independent';
CREATE INDEX IF NOT EXISTS orders_cash_pending_business_idx ON public.orders (business_id)
  WHERE cash_confirmed_at IS NULL AND status = 'delivered' AND driver_type = 'independent';

-- Las marcas solo cambian por las funciones de abajo (no por un UPDATE directo desde la API).
CREATE OR REPLACE FUNCTION public.orders_cash_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND current_setting('coco.cash_action', true) IS DISTINCT FROM 'on'
     AND (NEW.cash_handed_at IS DISTINCT FROM OLD.cash_handed_at
          OR NEW.cash_confirmed_at IS DISTINCT FROM OLD.cash_confirmed_at) THEN
    RAISE EXCEPTION 'La entrega del efectivo se registra desde su pantalla';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_cash_guard ON public.orders;
CREATE TRIGGER orders_cash_guard BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_cash_guard();

-- El repartidor marca que entrego el efectivo de uno o varios pedidos suyos (todos de un mismo negocio).
CREATE OR REPLACE FUNCTION public.driver_hand_cash(p_orders uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
  biz integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede hacer esto';
  END IF;
  SELECT count(DISTINCT business_id) INTO biz FROM public.orders WHERE id = ANY (p_orders);
  IF biz > 1 THEN
    RAISE EXCEPTION 'Entrega el efectivo de un negocio a la vez';
  END IF;
  PERFORM set_config('coco.cash_action', 'on', true);
  UPDATE public.orders SET cash_handed_at = now()
  WHERE id = ANY (p_orders) AND driver_id = auth.uid() AND driver_type = 'independent'
    AND kind = 'business' AND status = 'delivered' AND payment_status = 'paid' AND total > driver_fee
    AND cash_handed_at IS NULL AND cash_confirmed_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('coco.cash_action', 'off', true);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.driver_hand_cash(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_hand_cash(uuid[]) TO authenticated;

-- El negocio confirma que recibio el efectivo (aunque el repartidor no lo haya marcado antes).
CREATE OR REPLACE FUNCTION public.business_confirm_cash(p_orders uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer;
  r record;
BEGIN
  FOR r IN SELECT DISTINCT business_id FROM public.orders WHERE id = ANY (p_orders) LOOP
    IF NOT public.has_business_permission(r.business_id, 'orders_advance') THEN
      RAISE EXCEPTION 'No tienes permiso para confirmar el efectivo';
    END IF;
  END LOOP;
  PERFORM set_config('coco.cash_action', 'on', true);
  UPDATE public.orders SET cash_handed_at = coalesce(cash_handed_at, now()), cash_confirmed_at = now()
  WHERE id = ANY (p_orders) AND driver_type = 'independent' AND kind = 'business' AND status = 'delivered'
    AND payment_status = 'paid' AND total > driver_fee AND cash_confirmed_at IS NULL
    AND public.has_business_permission(business_id, 'orders_advance');
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('coco.cash_action', 'off', true);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.business_confirm_cash(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_confirm_cash(uuid[]) TO authenticated;
