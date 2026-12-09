-- Ronda de QA 5 (feedback del dueno del producto):
--  1. Apartado de citas opcional por negocio (businesses.deposit_required) y nunca mayor al subtotal.
--  2. Comprobante (foto) obligatorio cuando el cliente avisa que ya deposito (orders.deposit_proof_url).
--  3. Reportes de inasistencia: el negocio que atiende sin apartado reporta al cliente con evidencias y
--     el administrador da una advertencia o suspende la cuenta (client_reports).
--  4. Un negocio que aun no esta activo no puede invitar repartidores.
--  5. La placa del vehiculo ya no es obligatoria (se conserva si se captura).

ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS deposit_required boolean NOT NULL DEFAULT true;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS deposit_proof_url text;

CREATE OR REPLACE FUNCTION public.orders_check_business()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder", delivery_min_vehicle, fulfillment_modes, service_places, address, location,
         coalesce("openingHours", '[]'::jsonb) AS hours, timezone, deposit_amount, deposit_required, deposit_hold_minutes, service_slot_minutes INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF biz.status IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;
  IF NEW.subtotal < biz."minOrder" THEN
    RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz."minOrder", 'FM999990.00');
  END IF;
  IF NOT NEW.fulfillment = ANY (biz.fulfillment_modes) THEN
    RAISE EXCEPTION 'Este negocio no ofrece esa forma de entrega';
  END IF;
  IF NEW.fulfillment = 'delivery' THEN
    NEW.min_vehicle := biz.delivery_min_vehicle;
  ELSE
    -- Sin repartidor no hay envio.
    NEW.total := NEW.total - NEW.delivery_cost;
    NEW.delivery_cost := 0;
    NEW.min_vehicle := NULL;
  END IF;

  -- El apartado lo fija el negocio (o lo omite si no lo pide) y nunca supera el subtotal; el cliente no puede mandarlo.
  NEW.deposit_amount := CASE WHEN NEW.fulfillment = 'service' AND biz.deposit_required
    THEN least(biz.deposit_amount, NEW.subtotal) ELSE 0 END;
  NEW.deposit_paid_at := NULL;
  NEW.no_show := false;
  NEW.deposit_due_at := NULL;
  IF NEW.fulfillment <> 'service' THEN
    NEW.duration_minutes := NULL;
    NEW.total_is_estimate := false;
  END IF;

  IF NEW.fulfillment = 'service' THEN
    IF biz.deposit_required AND biz.deposit_amount < public.platform_setting('service_min_deposit') THEN
      RAISE EXCEPTION 'Este negocio aún no puede recibir citas';
    END IF;
    IF NEW.scheduled_for IS NULL OR NEW.scheduled_for <= now() THEN
      RAISE EXCEPTION 'Elige una fecha y hora futuras para la cita';
    END IF;
    IF NEW.scheduled_for > now() + interval '60 days' THEN
      RAISE EXCEPTION 'Solo se puede agendar con 60 días de anticipación';
    END IF;
    IF NEW.service_place IS NULL OR NOT NEW.service_place = ANY (biz.service_places) THEN
      RAISE EXCEPTION 'El negocio no atiende en ese lugar';
    END IF;
    NEW.duration_minutes := coalesce(NEW.duration_minutes, biz.service_slot_minutes);
    IF jsonb_array_length(biz.hours) > 0 AND NOT (
         public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for)
         AND public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for + make_interval(mins => NEW.duration_minutes - 1))
       ) THEN
      RAISE EXCEPTION 'El negocio no atiende a esa hora';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext(NEW.business_id::text));
    IF NOT public.service_slot_free(NEW.business_id, NEW.scheduled_for, NULL, NEW.duration_minutes) THEN
      RAISE EXCEPTION 'Ese horario ya no está disponible';
    END IF;
    -- El dueno tiene hasta 12 horas (o hasta la cita) para confirmar.
    NEW.expires_at := least(now() + interval '12 hours', NEW.scheduled_for);
    -- Sin apartado pagado a tiempo, la cita se libera (expire_unpaid_deposits).
    IF NEW.deposit_amount > 0 THEN
      NEW.deposit_due_at := least(now() + make_interval(mins => biz.deposit_hold_minutes), NEW.scheduled_for);
    END IF;
  END IF;

  -- Recoger en tienda o ir al negocio: la direccion es la del negocio.
  IF NEW.fulfillment = 'pickup' OR NEW.service_place = 'at_business' THEN
    -- Si el negocio aun no guardo direccion o ubicacion, se conserva lo que mando la app.
    NEW.delivery_address_text := coalesce(nullif(btrim(biz.address), ''), NEW.delivery_address_text);
    NEW.delivery_location := coalesce(biz.location, NEW.delivery_location);
  END IF;
  RETURN NEW;
END $function$;

DROP FUNCTION IF EXISTS public.client_report_deposit(uuid);
CREATE OR REPLACE FUNCTION public.client_report_deposit(p_order_id uuid, p_proof_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  owner_id uuid;
BEGIN
  SELECT id, client_id, business_id, status, fulfillment, deposit_amount, deposit_paid_at, deposit_reported_at, client_name
  INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por pagar';
  END IF;
  IF ord.deposit_paid_at IS NOT NULL OR ord.deposit_reported_at IS NOT NULL THEN
    RETURN;
  END IF;
  -- El comprobante debe ser una imagen subida a la carpeta del propio cliente.
  IF p_proof_url IS NULL OR p_proof_url NOT LIKE '%/customers/' || auth.uid()::text || '/%' THEN
    RAISE EXCEPTION 'Sube la foto de tu comprobante de transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET deposit_reported_at = now(), deposit_proof_url = p_proof_url WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = ord.business_id;
  PERFORM public.send_push(
    ARRAY[owner_id],
    'El cliente dice que ya depositó',
    coalesce(ord.client_name, 'Tu cliente') || ' transfirió $' || to_char(ord.deposit_amount, 'FM999999990.00') || ' y subió su comprobante. Revisa tu cuenta y confirma el apartado.',
    jsonb_build_object('type', 'deposit_reported', 'orderId', p_order_id)
  );
END $function$;
REVOKE ALL ON FUNCTION public.client_report_deposit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_report_deposit(uuid, text) TO authenticated;

-- Reporte de un cliente que no asistio a una cita sin apartado. Solo lo crea el negocio con
-- evidencias (capturas) y solo lo resuelve el administrador.
CREATE TABLE IF NOT EXISTS public.client_reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  business_id   uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_id     uuid NOT NULL,
  reason        text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  evidence_urls text[] NOT NULL CHECK (cardinality(evidence_urls) BETWEEN 1 AND 5),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  action        text CHECK (action IN ('warning', 'suspend')),
  admin_note    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS client_reports_one_per_order_idx ON public.client_reports (order_id);
CREATE INDEX IF NOT EXISTS client_reports_client_idx ON public.client_reports (client_id, status);
ALTER TABLE public.client_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_reports_select ON public.client_reports;
CREATE POLICY client_reports_select ON public.client_reports FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id));
REVOKE ALL ON public.client_reports FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.client_reports FROM authenticated;

CREATE OR REPLACE FUNCTION public.business_report_client(p_order_id uuid, p_reason text, p_evidence_urls text[])
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  rid uuid;
  url text;
BEGIN
  SELECT id, business_id, client_id, fulfillment, status, no_show, deposit_amount INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(ord.business_id) THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR NOT ord.no_show THEN
    RAISE EXCEPTION 'Solo se reporta a un cliente que no asistió a su cita';
  END IF;
  IF ord.deposit_amount > 0 THEN
    RAISE EXCEPTION 'Esta cita tenía apartado: ya lo conservas. Los reportes son para citas sin apartado';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'Cuenta qué pasó (mínimo 10 caracteres)';
  END IF;
  IF p_evidence_urls IS NULL OR cardinality(p_evidence_urls) NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Adjunta de 1 a 5 capturas como evidencia';
  END IF;
  -- Las evidencias deben estar en la carpeta del propio negocio.
  FOREACH url IN ARRAY p_evidence_urls LOOP
    IF url NOT LIKE '%/merchants/' || ord.business_id::text || '/%' THEN
      RAISE EXCEPTION 'Evidencia no válida';
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.client_reports WHERE order_id = p_order_id) THEN
    RAISE EXCEPTION 'Ya reportaste esta cita';
  END IF;
  INSERT INTO public.client_reports (order_id, business_id, client_id, reason, evidence_urls)
  VALUES (p_order_id, ord.business_id, ord.client_id, left(btrim(p_reason), 500), p_evidence_urls)
  RETURNING id INTO rid;
  RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.business_report_client(uuid, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_report_client(uuid, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_client_reports(p_status text DEFAULT 'open', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE (
    report_id uuid, order_id uuid, business_id uuid, business_name text, client_id uuid, client_name text,
    client_phone text, scheduled_for timestamptz, reason text, evidence_urls text[], status text, action text,
    admin_note text, prior_upheld integer, created_at timestamptz, resolved_at timestamptz
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, r.order_id, r.business_id, b.name::text, r.client_id, o.client_name::text, o.client_phone::text,
         o.scheduled_for, r.reason::text, r.evidence_urls, r.status::text, r.action::text, r.admin_note::text,
         (SELECT count(*)::integer FROM public.client_reports p WHERE p.client_id = r.client_id AND p.status = 'upheld' AND p.id <> r.id),
         r.created_at, r.resolved_at
  FROM public.client_reports r
  JOIN public.orders o ON o.id = r.order_id
  JOIN public.businesses b ON b.id = r.business_id
  WHERE p_status IS NULL OR r.status = p_status
  ORDER BY CASE WHEN r.status = 'open' THEN r.created_at END ASC NULLS LAST,
           coalesce(r.resolved_at, r.created_at) DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_client_reports(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_client_reports(text, integer, integer) TO authenticated;

-- p_upheld = false desestima; con true, p_action es 'warning' (aviso al cliente) o 'suspend' (cuenta suspendida).
CREATE OR REPLACE FUNCTION public.app_admin_resolve_client_report(p_id uuid, p_upheld boolean, p_note text, p_action text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  rep record;
  owner_id uuid;
BEGIN
  PERFORM public.assert_admin();
  IF p_upheld AND coalesce(p_action, '') NOT IN ('warning', 'suspend') THEN
    RAISE EXCEPTION 'Elige una advertencia o la suspensión';
  END IF;
  IF NOT p_upheld AND p_action IS NOT NULL THEN
    RAISE EXCEPTION 'Solo se sanciona cuando el reporte procede';
  END IF;
  SELECT * INTO rep FROM public.client_reports WHERE id = p_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya resuelto';
  END IF;
  UPDATE public.client_reports
  SET status = CASE WHEN p_upheld THEN 'upheld' ELSE 'dismissed' END, action = CASE WHEN p_upheld THEN p_action END,
      admin_note = nullif(btrim(coalesce(p_note, '')), ''), resolved_at = now()
  WHERE id = p_id;
  IF p_upheld AND p_action = 'suspend' THEN
    PERFORM public.admin_set_user_status(rep.client_id, 'suspended');
  END IF;
  IF p_upheld THEN
    PERFORM public.send_push(
      ARRAY[rep.client_id],
      CASE WHEN p_action = 'suspend' THEN 'Tu cuenta fue suspendida' ELSE 'Advertencia de la plataforma' END,
      CASE WHEN p_action = 'suspend' THEN 'Faltaste a una cita sin avisar y reincidir tiene consecuencias. Tu cuenta quedó suspendida; contáctanos si crees que es un error.'
        ELSE 'Faltaste a una cita sin avisar. Si vuelve a pasar tu cuenta podría suspenderse. Cancela con tiempo si no puedes asistir.' END,
      jsonb_build_object('type', 'client_warning', 'orderId', rep.order_id)
    );
  END IF;
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = rep.business_id;
  PERFORM public.send_push(
    ARRAY[owner_id],
    'Reporte revisado',
    CASE WHEN p_upheld THEN 'Revisamos tu reporte y tomamos medidas con el cliente.' ELSE 'Revisamos tu reporte y no pudimos comprobar la falta.' END,
    jsonb_build_object('type', 'client_report', 'orderId', rep.order_id)
  );
  PERFORM public.admin_log(CASE WHEN p_upheld THEN 'client_report_upheld' ELSE 'client_report_dismissed' END, 'client_report', p_id::text,
                           jsonb_build_object('note', p_note, 'action', p_action));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_resolve_client_report(uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_client_report(uuid, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_driver_by_code(p_business_id uuid, p_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  norm_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Fa-f]', '', 'g'));
  found_driver uuid;
  link_id uuid;
  max_attempts constant integer := 5;
  window_len constant interval := interval '15 minutes';
BEGIN
  IF NOT public.is_business_owner(p_business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar repartidores cuando la plataforma lo apruebe';
  END IF;

  DELETE FROM public.code_redeem_attempts WHERE attempted_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.code_redeem_attempts
      WHERE user_id = auth.uid() AND attempted_at > now() - window_len) >= max_attempts THEN
    RAISE EXCEPTION 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
  END IF;

  SELECT driver_id INTO found_driver
  FROM public.driver_link_codes
  WHERE code = norm_code AND expires_at > now()
  FOR UPDATE;

  IF found_driver IS NULL THEN
    INSERT INTO public.code_redeem_attempts (user_id) VALUES (auth.uid());
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.business_drivers
    WHERE business_id = p_business_id AND driver_id = found_driver
  ) THEN
    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';
  END IF;

  INSERT INTO public.business_drivers (business_id, driver_id)
  VALUES (p_business_id, found_driver)
  RETURNING id INTO link_id;

  DELETE FROM public.driver_link_codes WHERE code = norm_code;
  DELETE FROM public.code_redeem_attempts WHERE user_id = auth.uid();
  RETURN link_id;
END $function$;

CREATE OR REPLACE FUNCTION public.invite_existing_driver(p_business_id uuid, p_driver_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  link_id uuid;
BEGIN
  IF NOT public.is_business_owner(p_business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar repartidores cuando la plataforma lo apruebe';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.business_drivers bd
    WHERE bd.driver_id = p_driver_id
      AND bd.business_id <> p_business_id
      AND bd.status = 'active'
      AND public.is_business_owner(bd.business_id)
  ) THEN
    RAISE EXCEPTION 'Ese repartidor no pertenece a ninguno de tus otros negocios';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.business_drivers
    WHERE business_id = p_business_id AND driver_id = p_driver_id
  ) THEN
    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';
  END IF;

  INSERT INTO public.business_drivers (business_id, driver_id)
  VALUES (p_business_id, p_driver_id)
  RETURNING id INTO link_id;
  RETURN link_id;
END $function$;

CREATE OR REPLACE FUNCTION public.driver_save_vehicle(p_id uuid, p_type text, p_brand text, p_model text, p_color text, p_plate text, p_photo_url text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_plate text := nullif(upper(btrim(coalesce(p_plate, ''))), '');
  vid uuid;
  was_active boolean;
  old_type text;
  needs_plate boolean;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede registrar vehículos';
  END IF;
  SELECT requires_plate INTO needs_plate FROM public.vehicle_types
  WHERE id = p_type AND (active OR p_id IS NOT NULL);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tipo de vehículo no válido';
  END IF;
  -- La placa es opcional por ahora (a futuro volverá a exigirse); solo se descarta en vehículos que no usan placa.
  IF NOT needs_plate THEN
    v_plate := NULL;
  END IF;

  IF p_id IS NULL THEN
    IF (SELECT count(*) FROM public.driver_vehicles WHERE driver_id = auth.uid())
       >= public.platform_setting('driver_max_vehicles') THEN
      RAISE EXCEPTION 'Ya registraste el máximo de vehículos';
    END IF;
    INSERT INTO public.driver_vehicles (driver_id, type, brand, model, color, plate, photo_url, is_active)
    VALUES (
      auth.uid(), p_type, nullif(btrim(p_brand), ''), nullif(btrim(p_model), ''),
      nullif(btrim(p_color), ''), v_plate, p_photo_url,
      NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid())
    ) RETURNING id INTO vid;
    RETURN vid;
  END IF;

  SELECT is_active, type INTO was_active, old_type
  FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF was_active AND old_type <> p_type AND EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Termina tus pedidos en curso antes de cambiar el tipo de vehículo';
  END IF;

  UPDATE public.driver_vehicles
  SET type = p_type, brand = nullif(btrim(p_brand), ''), model = nullif(btrim(p_model), ''),
      color = nullif(btrim(p_color), ''), plate = v_plate, photo_url = p_photo_url
  WHERE id = p_id;
  IF was_active THEN
    PERFORM public.offer_open_orders_to_driver(auth.uid());
  END IF;
  RETURN p_id;
END $function$;

NOTIFY pgrst, 'reload schema';
