-- app_admin_set_setting solo exigia valor >= 0: aceptaba un porcentaje de 101, coco_sponsor_enabled = 2,
-- driver_max_vehicles = 0 o 1000 y tarifas de 99,999,999. Ahora cada ajuste tiene su rango.
CREATE OR REPLACE FUNCTION public.app_admin_set_setting(p_key text, p_value numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  old_value numeric;
  lo numeric := 0;
  hi numeric := 100000;
  whole boolean := false;
BEGIN
  PERFORM public.assert_admin();

  CASE p_key
    WHEN 'fee_order_percent', 'service_cancel_fee_percent', 'service_commission_percent' THEN
      hi := 100;
    WHEN 'coco_sponsor_enabled' THEN
      hi := 1; whole := true;
    WHEN 'driver_max_vehicles' THEN
      lo := 1; hi := 10; whole := true;
    WHEN 'errand_max_open_per_client' THEN
      lo := 1; hi := 20; whole := true;
    WHEN 'errand_open_minutes' THEN
      lo := 5; hi := 1440; whole := true;
    WHEN 'service_unconfirmed_days' THEN
      lo := 1; hi := 90; whole := true;
    WHEN 'service_unconfirmed_limit' THEN
      lo := 1; hi := 20; whole := true;
    WHEN 'service_refund_max_days' THEN
      hi := 30; whole := true;
    WHEN 'service_refund_report_hours' THEN
      lo := 1; hi := 720; whole := true;
    WHEN 'service_cancel_grace_minutes' THEN
      hi := 10080; whole := true;
    WHEN 'delivery_included_km' THEN
      hi := 100;
    ELSE
      NULL;
  END CASE;
  IF p_value IS NULL OR p_value < lo OR p_value > hi OR (whole AND p_value <> trunc(p_value)) THEN
    RAISE EXCEPTION '%', format('El valor debe estar entre %s y %s%s', lo, hi, CASE WHEN whole THEN ' (entero)' ELSE '' END);
  END IF;

  SELECT value INTO old_value FROM public.platform_settings WHERE key = p_key;
  PERFORM public.admin_set_setting(p_key, p_value);
  PERFORM public.admin_log('setting', 'setting', p_key, jsonb_build_object('from', old_value, 'to', p_value));
END $$;
