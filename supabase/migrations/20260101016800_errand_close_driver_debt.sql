-- 1) Un mandado guarda cuando lo tomaron: sin `accepted_at` el cierre automatico nunca lo cerraba ni cobraba.
-- 2) Un repartidor con adeudo no puede eliminar su cuenta (igual que un negocio).

CREATE OR REPLACE FUNCTION public.orders_set_accepted_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.accepted_at := OLD.accepted_at;
  END IF;
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' AND NEW.accepted_at IS NULL THEN
    NEW.accepted_at := now();
  END IF;
  -- Un mandado nace aceptado: cuenta desde que lo toma el repartidor (y se reinicia si lo toma otro).
  IF NEW.kind = 'errand' AND NEW.status = 'assigned' AND OLD.status IS DISTINCT FROM 'assigned' THEN
    NEW.accepted_at := now();
  END IF;
  RETURN NEW;
END $$;

-- Los que ya estan en curso tienen el plazo completo desde hoy.
UPDATE public.orders SET accepted_at = now()
WHERE kind = 'errand' AND status IN ('assigned', 'in_transit') AND accepted_at IS NULL;

-- Aviso al repartidor unas 2 horas antes del cierre. Corre cada hora: cada mandado cae una sola vez.
CREATE OR REPLACE FUNCTION public.errand_close_warn() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  hrs int := public.platform_setting('order_auto_close_hours')::int;
  r record;
BEGIN
  IF hrs <= 2 THEN
    RETURN;
  END IF;
  FOR r IN
    SELECT o.id, o.driver_id FROM public.orders o
    WHERE o.kind = 'errand' AND o.status IN ('assigned', 'in_transit') AND o.cancel_requested_at IS NULL
      AND o.accepted_at <= now() - make_interval(hours => hrs - 2)
      AND o.accepted_at > now() - make_interval(hours => hrs - 1)
  LOOP
    PERFORM public.send_push(ARRAY[r.driver_id], 'Cierra tu mandado',
      'Si ya lo hiciste, márcalo como entregado. En unas 2 horas se cierra solo y se cobra la comisión.',
      jsonb_build_object('type', 'order_assigned', 'orderId', r.id));
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.errand_close_warn() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('errand-close-warn', '23 * * * *', 'select public.errand_close_warn()');

DO $do$
DECLARE
  src text := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  anchor text := 'PERFORM set_config(''coco.business_admin'', ''on'', true);';
BEGIN
  IF position(anchor IN src) = 0 THEN
    RAISE EXCEPTION 'No se pudo ajustar delete_my_account';
  END IF;
  EXECUTE replace(src, anchor,
    E'IF public.billing_balance(NULL, uid) > 0 THEN\n    RAISE EXCEPTION ''Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta'';\n  END IF;\n\n  ' || anchor);
END $do$;

NOTIFY pgrst, 'reload schema';
