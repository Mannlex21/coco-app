-- Formas de pago que el admin puede apagar. Aquí solo las que ya tienen efecto: la transferencia del apartado de
-- citas y del anticipo de encargos. Apagada, los pedidos nuevos no piden ese pago por adelantado.
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('pay_service_transfer', 1, 'Apagado: las citas nuevas no piden apartado por transferencia', 'Transferencia en citas (apartado)', 'bool', 0, 1),
  ('pay_order_transfer', 1, 'Apagado: los encargos nuevos no piden anticipo por transferencia', 'Transferencia en pedidos (anticipo de encargos)', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;

-- Se parchan las funciones vigentes (varias migraciones anteriores ya las reescriben igual); falla si no encaja.
DO $do$
DECLARE
  patch record;
  src text;
BEGIN
  FOR patch IN SELECT * FROM (VALUES
    ('orders_check_business', 'THEN least(biz.deposit_amount, NEW.subtotal) ELSE 0 END',
     'THEN least(biz.deposit_amount, NEW.subtotal) * public.platform_setting(''pay_service_transfer'') ELSE 0 END'),
    ('order_items_resync_total', 'round(sub * biz.pct / 100.0, 2)',
     'round(sub * biz.pct / 100.0, 2) * public.platform_setting(''pay_order_transfer'')')
  ) AS t(fn, old, new) LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT src
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = patch.fn;
    IF position(patch.old IN src) = 0 THEN
      RAISE EXCEPTION 'No se encontró el cálculo del apartado en %', patch.fn;
    END IF;
    EXECUTE replace(src, patch.old, patch.new);
  END LOOP;
END $do$;
