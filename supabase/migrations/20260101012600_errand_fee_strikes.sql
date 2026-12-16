-- Monetizacion, etapa 2: comision del repartidor en mandados y fletes, y cancelaciones/soltadas
-- gratis al mes antes de cobrar.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('fee_errand_percent', 10, 'Comisión de Coco en mandados y fletes (% de la tarifa final, la paga el repartidor)'),
  ('free_cancels_month', 3,  'Cancelaciones de pedidos aceptados (negocio) o mandados soltados (repartidor) sin costo al mes')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.fee_strikes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid REFERENCES public.users(id) ON DELETE CASCADE,
  order_id    uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_strikes_business_idx ON public.fee_strikes (business_id, created_at);
CREATE INDEX IF NOT EXISTS fee_strikes_driver_idx ON public.fee_strikes (driver_id, created_at);
ALTER TABLE public.fee_strikes ENABLE ROW LEVEL SECURITY; -- solo por disparadores

-- Cuantas lleva este mes, contando la que se esta registrando.
CREATE OR REPLACE FUNCTION public.fee_add_strike(p_business uuid, p_driver uuid, p_order uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  INSERT INTO public.fee_strikes (business_id, driver_id, order_id) VALUES (p_business, p_driver, p_order);
  RETURN (SELECT count(*) FROM public.fee_strikes s
          WHERE (s.business_id = p_business OR s.driver_id = p_driver)
            AND s.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City');
END $$;
REVOKE ALL ON FUNCTION public.fee_add_strike(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Mandado o flete entregado: el repartidor debe el % de la tarifa final (no del dinero adelantado).
CREATE OR REPLACE FUNCTION public.orders_errand_fee() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
BEGIN
  fee := public.fee_after_offers(
    round(coalesce(NEW.delivery_cost, 0) * public.platform_setting('fee_errand_percent') / 100, 2), NULL, NEW.driver_id);
  NEW.platform_fee := fee;
  IF fee > 0 THEN
    INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
    VALUES (NEW.driver_id, NEW.id, 'platform_fee', fee, 'Comisión por mandado');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_zz_errand_fee ON public.orders;
CREATE TRIGGER orders_zz_errand_fee BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'delivered' AND NEW.kind = 'errand' AND NEW.driver_id IS NOT NULL)
  EXECUTE FUNCTION public.orders_errand_fee();

-- El negocio cancela un pedido que ya habia aceptado (las citas tienen su propia regla).
CREATE OR REPLACE FUNCTION public.orders_cancel_fee() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
BEGIN
  IF public.fee_add_strike(NEW.business_id, NULL, NEW.id) > public.platform_setting('free_cancels_month') THEN
    fee := public.fee_after_offers(public.business_fee(NEW.subtotal), NEW.business_id, NULL);
    IF fee > 0 THEN
      NEW.platform_fee := fee;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cancelación de un pedido aceptado');
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_zz_cancel_fee ON public.orders;
CREATE TRIGGER orders_zz_cancel_fee BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled' AND NEW.cancelled_by = 'business'
        AND NEW.kind = 'business' AND NEW.fulfillment <> 'service' AND OLD.accepted_at IS NOT NULL
        AND NEW.no_show IS NOT TRUE)
  EXECUTE FUNCTION public.orders_cancel_fee();

-- El repartidor suelta un mandado que habia tomado.
CREATE OR REPLACE FUNCTION public.orders_release_fee() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
BEGIN
  IF current_setting('coco.driver_release', true) = 'on'
     AND public.fee_add_strike(NULL, OLD.driver_id, NEW.id) > public.platform_setting('free_cancels_month') THEN
    fee := public.fee_after_offers(
      round(coalesce(NEW.delivery_cost, 0) * public.platform_setting('fee_errand_percent') / 100, 2), NULL, OLD.driver_id);
    IF fee > 0 THEN
      INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
      VALUES (OLD.driver_id, NEW.id, 'charge', fee, 'Mandado soltado');
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_release_fee ON public.orders;
CREATE TRIGGER orders_release_fee AFTER UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status = 'assigned' AND NEW.status = 'accepted' AND NEW.kind = 'errand' AND OLD.driver_id IS NOT NULL)
  EXECUTE FUNCTION public.orders_release_fee();
