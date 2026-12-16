-- Ajustes con nombre, tipo y limites en la tabla; envio entre zonas hasta $99,000; topes a lo que escribe el admin.

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS label text,
  ADD COLUMN IF NOT EXISTS kind text CHECK (kind IN ('bool', 'int', 'money', 'percent')),
  ADD COLUMN IF NOT EXISTS min_value numeric,
  ADD COLUMN IF NOT EXISTS max_value numeric;

-- Los ajustes sin tipo ya no se usan y dejan de mostrarse.
UPDATE public.platform_settings s SET label = v.label, kind = v.kind, min_value = v.lo, max_value = v.hi
FROM (VALUES
  ('billing_due_days', 'Plazo para pagar', 'int', 1, 60),
  ('billing_min_amount', 'Corte mínimo', 'money', 0, 100000),
  ('coco_sponsor_enabled', 'Envío gratis de Coco', 'bool', 0, 1),
  ('coco_sponsor_weekly_cap', 'Tope de envío gratis', 'money', 0, 100000),
  ('delivery_free_requires_fee_cover', 'Envío gratis debe cubrir tarifa', 'bool', 0, 1),
  ('driver_max_vehicles', 'Vehículos por repartidor', 'int', 1, 10),
  ('errand_max_advance', 'Adelanto máximo', 'money', 0, 100000),
  ('errand_max_open_per_client', 'Mandados abiertos', 'int', 1, 20),
  ('errand_min_fee_document', 'Mínimo documentos', 'money', 0, 10000),
  ('errand_min_fee_freight', 'Mínimo flete', 'money', 0, 10000),
  ('errand_min_fee_simple', 'Mínimo mandado simple', 'money', 0, 10000),
  ('errand_min_fee_with_wait', 'Mínimo con espera', 'money', 0, 10000),
  ('errand_open_minutes', 'Vigencia de mandado', 'int', 5, 1440),
  ('fee_errand_percent', 'Comisión de mandados', 'percent', 0, 100),
  ('fee_order_fixed', 'Cuota por pedido', 'money', 0, 1000),
  ('fee_order_percent', 'Comisión por pedido', 'percent', 0, 100),
  ('fee_service_fixed', 'Cuota por cita', 'money', 0, 1000),
  ('free_cancels_month', 'Cancelaciones gratis', 'int', 0, 100),
  ('launch_free_months', 'Meses sin comisión', 'int', 0, 36),
  ('offer_ttl_seconds', 'Duración de la oferta', 'int', 30, 600),
  ('order_auto_close_hours', 'Cierre automático', 'int', 0, 720),
  ('order_max_quantity_per_item', 'Unidades por producto', 'int', 1, 999),
  ('service_booking_grace_minutes', 'Gracia al apartar', 'int', 0, 1440),
  ('service_late_cancel_hours', 'Cancelación tardía', 'int', 0, 168),
  ('service_late_cancel_limit', 'Límite de cancelaciones', 'int', 0, 50),
  ('service_min_deposit', 'Apartado mínimo', 'money', 0, 100000),
  ('service_no_show_minutes', 'Tolerancia de cita', 'int', 0, 240),
  ('service_proposal_hours', 'Vigencia de propuesta', 'int', 1, 168),
  ('service_refund_max_days', 'Días para devolución', 'int', 0, 30),
  ('service_refund_report_hours', 'Plazo para devolver', 'int', 1, 720),
  ('service_unconfirmed_days', 'Periodo sin confirmar', 'int', 1, 90),
  ('service_unconfirmed_limit', 'Citas sin confirmar', 'int', 0, 20),
  ('wait_block_price', 'Precio de espera extra', 'money', 0, 1000),
  ('wait_included_minutes', 'Espera incluida', 'int', 0, 240),
  ('wait_max_minutes', 'Espera máxima', 'int', 10, 240)
) AS v(key, label, kind, lo, hi)
WHERE s.key = v.key;

DROP FUNCTION IF EXISTS public.app_admin_settings();
CREATE FUNCTION public.app_admin_settings()
  RETURNS TABLE (key text, value numeric, description text, updated_at timestamptz,
                 label text, kind text, min_value numeric, max_value numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY SELECT s.key::text, s.value::numeric, s.description::text, s.updated_at,
                      s.label, s.kind, s.min_value, s.max_value
  FROM public.platform_settings s WHERE s.kind IS NOT NULL ORDER BY s.label;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_set_setting(p_key text, p_value numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  s public.platform_settings;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO s FROM public.platform_settings WHERE key = p_key;
  IF NOT FOUND OR s.kind IS NULL THEN
    RAISE EXCEPTION 'Configuración desconocida: %', p_key;
  END IF;
  IF p_value IS NULL OR p_value < s.min_value OR p_value > s.max_value
     OR (s.kind IN ('bool', 'int') AND p_value <> trunc(p_value)) OR p_value <> round(p_value, 2) THEN
    RAISE EXCEPTION 'El valor debe estar entre % y %', s.min_value, s.max_value;
  END IF;
  PERFORM public.admin_set_setting(p_key, p_value);
  PERFORM public.admin_log('setting', 'setting', p_key, jsonb_build_object('from', s.value, 'to', p_value));
END $$;

DO $do$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.municipality_fees'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%1000%'
  LOOP
    EXECUTE format('ALTER TABLE public.municipality_fees DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $do$;
ALTER TABLE public.municipality_fees DROP CONSTRAINT IF EXISTS municipality_fees_value_range;
ALTER TABLE public.municipality_fees ADD CONSTRAINT municipality_fees_value_range
  CHECK (fee_value >= 0 AND fee_value <= CASE fee_kind WHEN 'percent' THEN 100 ELSE 99000 END);
ALTER TABLE public.municipality_fees DROP CONSTRAINT IF EXISTS municipality_fees_min_max_range;
ALTER TABLE public.municipality_fees ADD CONSTRAINT municipality_fees_min_max_range
  CHECK (fee_min >= 0 AND fee_max <= 99000 AND fee_min <= fee_max);

CREATE OR REPLACE FUNCTION public.app_admin_set_municipality_fee(p_a text, p_b text, p_kind text, p_value numeric DEFAULT NULL::numeric, p_min numeric DEFAULT 0, p_max numeric DEFAULT 99000, p_minutes integer DEFAULT 45, p_grace integer DEFAULT 25)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  a text := least(p_a, p_b);
  b text := greatest(p_a, p_b);
  old_row jsonb;
BEGIN
  PERFORM public.assert_admin();
  IF a IS NULL OR b IS NULL THEN
    RAISE EXCEPTION 'Elige las dos zonas';
  END IF;
  IF (SELECT count(*) FROM public.mx_zones z WHERE z.key IN (a, b)) <> (CASE WHEN a = b THEN 1 ELSE 2 END) THEN
    RAISE EXCEPTION 'Zona no válida';
  END IF;
  IF p_kind IS NOT NULL THEN
    IF p_kind NOT IN ('fixed', 'percent') THEN
      RAISE EXCEPTION 'Elige monto fijo o porcentaje';
    END IF;
    IF p_kind = 'percent' AND (p_value IS NULL OR p_value < 0 OR p_value > 100) THEN
      RAISE EXCEPTION 'El porcentaje debe estar entre 0 y 100';
    END IF;
    IF p_kind = 'fixed' AND (p_value IS NULL OR p_value < 0 OR p_value > 99000) THEN
      RAISE EXCEPTION 'El envío debe estar entre $0 y $99,000';
    END IF;
    IF p_kind = 'percent' AND (p_min < 0 OR p_max > 99000 OR p_min > p_max) THEN
      RAISE EXCEPTION 'El mínimo y el máximo del envío deben estar entre $0 y $99,000, con el mínimo menor al máximo';
    END IF;
    IF p_minutes NOT BETWEEN 5 AND 480 THEN
      RAISE EXCEPTION 'El tiempo de entrega debe estar entre 5 y 480 minutos';
    END IF;
    IF p_grace NOT BETWEEN 0 AND 200 THEN
      RAISE EXCEPTION 'La gracia debe estar entre 0 y 200 por ciento';
    END IF;
  END IF;

  SELECT to_jsonb(f) - 'updated_by' INTO old_row FROM public.municipality_fees f
  WHERE f.municipality_a = a AND f.municipality_b = b FOR UPDATE;

  IF p_kind IS NULL THEN
    DELETE FROM public.municipality_fees f WHERE f.municipality_a = a AND f.municipality_b = b;
  ELSE
    INSERT INTO public.municipality_fees AS f (municipality_a, municipality_b, fee_kind, fee_value, fee_min, fee_max,
                                               delivery_minutes, grace_percent, updated_at, updated_by)
    VALUES (a, b, p_kind, round(p_value, 2), CASE WHEN p_kind = 'percent' THEN round(p_min, 2) ELSE 0 END,
            CASE WHEN p_kind = 'percent' THEN round(p_max, 2) ELSE 99000 END, p_minutes, p_grace, now(), auth.uid())
    ON CONFLICT (municipality_a, municipality_b) DO UPDATE
      SET fee_kind = EXCLUDED.fee_kind, fee_value = EXCLUDED.fee_value, fee_min = EXCLUDED.fee_min,
          fee_max = EXCLUDED.fee_max, delivery_minutes = EXCLUDED.delivery_minutes,
          grace_percent = EXCLUDED.grace_percent, updated_at = now(), updated_by = auth.uid();
  END IF;

  PERFORM public.admin_log('municipality_fee', 'municipality_pair', a || ' ↔ ' || b,
    jsonb_build_object('from', old_row, 'to', CASE WHEN p_kind IS NULL THEN NULL ELSE
      jsonb_build_object('kind', p_kind, 'value', p_value, 'min', p_min, 'max', p_max, 'minutes', p_minutes, 'grace', p_grace) END));
END $function$;

CREATE OR REPLACE FUNCTION public.offer_order_to_independents(p_order_id uuid, p_price numeric DEFAULT NULL::numeric)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  base numeric;
  total integer;
  until_at timestamptz;
BEGIN
  SELECT o.business_id, o.status, o.driver_id, o.fulfillment, o.offer_until, o.driver_fee, o.driver_fee_extra INTO ord
  FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL OR ord.fulfillment <> 'delivery' THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;
  IF ord.offer_until IS NOT NULL AND ord.offer_until > now() THEN
    RAISE EXCEPTION 'Ya se está buscando repartidor: espera a que termine el tiempo de espera';
  END IF;
  base := ord.driver_fee - ord.driver_fee_extra;
  IF p_price IS NOT NULL THEN
    IF p_price > 99000 THEN
      RAISE EXCEPTION 'El envío que ofreces no puede pasar de $99,000';
    END IF;
    IF p_price < base THEN
      RAISE EXCEPTION 'No puedes ofrecer menos de lo pactado con el cliente ($%)', to_char(base, 'FM999990.00');
    END IF;
    UPDATE public.orders SET driver_fee = round(p_price, 2), driver_fee_extra = round(p_price, 2) - base
    WHERE id = p_order_id;
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*), max(expires_at) INTO total, until_at FROM public.order_offers
  WHERE order_id = p_order_id AND expires_at > now();
  IF total = 0 THEN
    RAISE EXCEPTION '%', public.no_independent_reason(p_order_id);
  END IF;
  UPDATE public.orders SET offer_until = until_at WHERE id = p_order_id;
  RETURN total;
END $function$;

ALTER TABLE public.admin_access_requests DROP CONSTRAINT IF EXISTS admin_access_requests_reject_reason_len;
ALTER TABLE public.admin_access_requests ADD CONSTRAINT admin_access_requests_reject_reason_len CHECK (reject_reason IS NULL OR char_length(reject_reason) <= 200);
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_reject_reason_len;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_reject_reason_len CHECK (reject_reason IS NULL OR char_length(reject_reason) <= 200);
ALTER TABLE public.payment_receipts DROP CONSTRAINT IF EXISTS payment_receipts_admin_note_len;
ALTER TABLE public.payment_receipts ADD CONSTRAINT payment_receipts_admin_note_len CHECK (admin_note IS NULL OR char_length(admin_note) <= 200);
ALTER TABLE public.cash_reports DROP CONSTRAINT IF EXISTS cash_reports_admin_note_len;
ALTER TABLE public.cash_reports ADD CONSTRAINT cash_reports_admin_note_len CHECK (admin_note IS NULL OR char_length(admin_note) <= 300);
ALTER TABLE public.client_reports DROP CONSTRAINT IF EXISTS client_reports_admin_note_len;
ALTER TABLE public.client_reports ADD CONSTRAINT client_reports_admin_note_len CHECK (admin_note IS NULL OR char_length(admin_note) <= 300);
ALTER TABLE public.service_reports DROP CONSTRAINT IF EXISTS service_reports_admin_note_len;
ALTER TABLE public.service_reports ADD CONSTRAINT service_reports_admin_note_len CHECK (admin_note IS NULL OR char_length(admin_note) <= 300);
ALTER TABLE public.business_ledger DROP CONSTRAINT IF EXISTS business_ledger_note_len;
ALTER TABLE public.business_ledger ADD CONSTRAINT business_ledger_note_len CHECK (note IS NULL OR char_length(note) <= 300);
ALTER TABLE public.driver_ledger DROP CONSTRAINT IF EXISTS driver_ledger_note_len;
ALTER TABLE public.driver_ledger ADD CONSTRAINT driver_ledger_note_len CHECK (note IS NULL OR char_length(note) <= 300);
ALTER TABLE public.business_categories DROP CONSTRAINT IF EXISTS business_categories_position_range;
ALTER TABLE public.business_categories ADD CONSTRAINT business_categories_position_range CHECK (position BETWEEN 0 AND 999);
ALTER TABLE public.business_category_groups DROP CONSTRAINT IF EXISTS business_category_groups_position_range;
ALTER TABLE public.business_category_groups ADD CONSTRAINT business_category_groups_position_range CHECK (position BETWEEN 0 AND 999);
ALTER TABLE public.vehicle_types DROP CONSTRAINT IF EXISTS vehicle_types_rank_max;
ALTER TABLE public.vehicle_types ADD CONSTRAINT vehicle_types_rank_max CHECK (rank <= 100);
ALTER TABLE public.business_ledger DROP CONSTRAINT IF EXISTS business_ledger_amount_range;
ALTER TABLE public.business_ledger ADD CONSTRAINT business_ledger_amount_range CHECK (abs(amount) <= 1000000);
