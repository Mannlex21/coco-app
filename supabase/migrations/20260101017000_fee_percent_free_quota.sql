-- Cuota nueva: negocios 10 pedidos o citas gratis al mes (por dueño) y despues un % del subtotal con maximo;
-- repartidores 10 mandados o fletes gratis al mes y despues su % de siempre. Todo editable en app-admin → Ajustes.
-- Las penalizaciones (cancelaciones, mandado soltado, reporte no procedente) no usan los gratis.

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('fee_order_max',    15, 'Máximo (MXN) que cobra el porcentaje por un pedido o cita (0 = sin máximo)', 'Comisión máxima por pedido', 'money', 0, 1000),
  ('fee_free_orders',  10, 'Pedidos y citas sin comisión cada mes, por dueño', 'Pedidos gratis al mes', 'int', 0, 1000),
  ('fee_free_errands', 10, 'Mandados y fletes sin comisión cada mes, por repartidor', 'Mandados gratis al mes', 'int', 0, 1000)
ON CONFLICT (key) DO NOTHING;

UPDATE public.platform_settings SET value = 0, label = 'Cuota fija por pedido (0 = usar %)' WHERE key = 'fee_order_fixed';
UPDATE public.platform_settings SET value = 4, label = 'Comisión por pedido y cita' WHERE key = 'fee_order_percent';
-- Las citas pagan igual que los pedidos.
DELETE FROM public.platform_settings WHERE key = 'fee_service_fixed';

-- Gratis ya usados. Uno por cobro que habria existido.
CREATE TABLE IF NOT EXISTS public.fee_free_uses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  is_driver  boolean NOT NULL,
  order_id   uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_free_uses_account_idx ON public.fee_free_uses (account_id, is_driver, created_at);
ALTER TABLE public.fee_free_uses ENABLE ROW LEVEL SECURITY; -- solo por funciones

CREATE OR REPLACE FUNCTION public.fee_free_used(p_account uuid, p_driver boolean) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT count(*)::int FROM public.fee_free_uses
  WHERE account_id = p_account AND is_driver = p_driver
    AND created_at >= date_trunc('month', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City'
$$;
REVOKE ALL ON FUNCTION public.fee_free_used(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Usa uno de los gratis del mes, si queda. p_business = pedido o cita (cuenta del dueño); p_driver = mandado.
CREATE OR REPLACE FUNCTION public.fee_take_free(p_business uuid, p_driver uuid, p_order uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  drv boolean := p_driver IS NOT NULL;
  account uuid := coalesce(p_driver, (SELECT b."ownerId" FROM public.businesses b WHERE b.id = p_business));
BEGIN
  IF account IS NULL THEN
    RETURN false;
  END IF;
  -- Dos entregas a la vez no pueden tomar el mismo ultimo gratis.
  PERFORM pg_advisory_xact_lock(hashtextextended('fee_free:' || account::text, 0));
  IF public.fee_free_used(account, drv)
     >= public.platform_setting(CASE WHEN drv THEN 'fee_free_errands' ELSE 'fee_free_orders' END) THEN
    RETURN false;
  END IF;
  INSERT INTO public.fee_free_uses (account_id, is_driver, order_id) VALUES (account, drv, p_order);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.fee_take_free(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.business_fee(p_subtotal numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN public.platform_setting('fee_order_fixed') > 0 THEN public.platform_setting('fee_order_fixed')
              -- least ignora el NULL: maximo 0 = sin maximo.
              ELSE least(round(p_subtotal * least(public.platform_setting('fee_order_percent'), 100) / 100, 2),
                         nullif(public.platform_setting('fee_order_max'), 0)) END
$$;

CREATE OR REPLACE FUNCTION public.service_fee(p_business uuid, p_subtotal numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT public.fee_after_offers(public.business_fee(p_subtotal), p_business, NULL) $$;
REVOKE ALL ON FUNCTION public.service_fee(uuid, numeric) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  fn record;
  src text;
BEGIN
  FOR fn IN SELECT * FROM (VALUES
    ('orders_settle_delivered', 'NEW.platform_fee := fee;',
     'IF fee > 0 AND public.fee_take_free(NEW.business_id, NULL, NEW.id) THEN fee := 0; END IF;
  NEW.platform_fee := fee;'),
    ('orders_service_commission', 'public.service_fee(NEW.business_id)', 'public.service_fee(NEW.business_id, NEW.subtotal)'),
    -- Citas hechas, inasistencia y cancelacion tardia del cliente usan los gratis; la del negocio es penalizacion.
    ('orders_service_commission', 'IF fee > 0 AND NEW.fulfillment = ''service'' THEN',
     'IF fee > 0 AND NEW.fulfillment = ''service''
     AND NOT (NEW.status = ''cancelled'' AND NEW.cancelled_by = ''business'' AND NEW.no_show IS NOT TRUE) THEN
    IF public.fee_take_free(NEW.business_id, NULL, NEW.id) THEN fee := 0; END IF;
  END IF;
  IF fee > 0 AND NEW.fulfillment = ''service'' THEN'),
    ('orders_errand_fee', 'NEW.platform_fee := fee;',
     'IF fee > 0 AND public.fee_take_free(NULL, NEW.driver_id, NEW.id) THEN fee := 0; END IF;
  NEW.platform_fee := fee;'),
    -- La app muestra cuantos gratis lleva la cuenta.
    ('billing_summary', '''bank'', (SELECT',
     '''free_used'', public.fee_free_used(CASE WHEN p_business IS NULL THEN auth.uid()
      ELSE (SELECT b."ownerId" FROM public.businesses b WHERE b.id = p_business) END, p_business IS NULL),
    ''bank'', (SELECT')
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

DROP FUNCTION IF EXISTS public.service_fee(uuid);

NOTIFY pgrst, 'reload schema';
