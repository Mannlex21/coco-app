-- Auditoría del 24-Dic-2026. Todo sirve con las apps ya publicadas; lo que las rompería está en supabase/pendientes/.

-- ---------- Archivos: un empleado escribe solo las carpetas de su permiso ----------
CREATE OR REPLACE FUNCTION public.can_write_media(p_name text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT auth.uid() IS NOT NULL
    AND split_part(p_name, '/', 1) IN ('customers', 'drivers', 'merchants')
    AND (
      split_part(p_name, '/', 2) = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id::text = split_part(p_name, '/', 2)
          AND (b."ownerId" = auth.uid()
               -- Sin permiso para la carpeta (logo, portada, cuotas) el CASE da NULL: solo el dueño.
               OR (split_part(p_name, '/', 1) = 'merchants'
                   AND public.has_business_permission(b.id, CASE split_part(p_name, '/', 3)
                         WHEN 'products' THEN 'catalog_edit'
                         WHEN 'modifiers' THEN 'catalog_edit'
                         WHEN 'refunds' THEN 'deposit_manage'
                         WHEN 'reports' THEN 'client_report'
                       END)))
      )
      OR public.is_admin()
    )
$$;

-- Ninguna app borra del bucket privado: un comprobante ya enviado no desaparece.
ALTER POLICY coco_private_delete ON storage.objects
  USING (bucket_id = 'coco-private' AND public.is_admin());

-- ---------- Pedidos: la fecha de creación y la marca de alcohol las pone la base ----------
CREATE OR REPLACE FUNCTION public.orders_system_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND
     ROW(NEW.created_at, NEW.has_alcohol, NEW.offer_until, NEW.no_driver_at, NEW.in_transit_at, NEW.report_available_at, NEW.assigned_at,
         NEW.started_at, NEW.auto_closed_at, NEW.client_says_received_at, NEW.driver_fee, NEW.driver_fee_extra, NEW.shipping_credit)
     IS DISTINCT FROM
     ROW(OLD.created_at, OLD.has_alcohol, OLD.offer_until, OLD.no_driver_at, OLD.in_transit_at, OLD.report_available_at, OLD.assigned_at,
         OLD.started_at, OLD.auto_closed_at, OLD.client_says_received_at, OLD.driver_fee, OLD.driver_fee_extra, OLD.shipping_credit) THEN
    RAISE EXCEPTION 'Ese dato del pedido solo lo escribe el sistema';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.orders_system_columns_insert() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    -- Con una fecha futura, un pedido con tarjeta sin pagar no vencía nunca.
    NEW.created_at := now();
    NEW.has_alcohol := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_000_system_columns_insert ON public.orders;
CREATE TRIGGER orders_000_system_columns_insert BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_system_columns_insert();

-- ---------- Aviso de pedido nuevo: cuando ya tiene artículos ----------
-- La app crea el pedido y luego sus artículos; si estos fallaban, el negocio ya había oído un pedido que se borraba.
-- Las citas (book_service) van en una sola transacción y siguen avisando al crear el pedido.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.orders_push_notify()'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'IF TG_OP = ''INSERT'' THEN',
    'IF TG_OP = ''INSERT'' AND NEW.fulfillment <> ''service'' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = ''INSERT'' THEN');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar orders_push_notify'; END IF;
  EXECUTE out;
END $do$;

CREATE OR REPLACE FUNCTION public.order_items_new_order_push() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE o record;
BEGIN
  FOR o IN
    SELECT r.id, r.business_id, r.fulfillment, r.client_name, r.scheduled_for, r.total, b.timezone
    FROM public.orders r
    JOIN public.businesses b ON b.id = r.business_id
    WHERE r.id IN (SELECT order_id FROM new_rows)
      AND r.kind = 'business' AND r.fulfillment <> 'service' AND r.status = 'pending'
      -- Con tarjeta avisa order_card_paid al cobrar.
      AND r.payment_method <> 'card'
      -- Solo con los primeros artículos.
      AND (SELECT count(*) FROM public.order_items i WHERE i.order_id = r.id)
        = (SELECT count(*) FROM new_rows n WHERE n.order_id = r.id)
  LOOP
    PERFORM public.send_push(
      public.business_notify_targets(o.business_id, 'orders_new'),
      CASE o.fulfillment WHEN 'pickup' THEN 'Nuevo pedido para recoger' ELSE 'Nuevo pedido' END,
      coalesce(o.client_name, 'Un cliente')
        || CASE WHEN o.scheduled_for IS NOT NULL THEN ' · ' || to_char(o.scheduled_for AT TIME ZONE o.timezone, 'DD/MM HH24:MI') ELSE '' END
        || ' · $' || to_char(o.total, 'FM999999990.00'),
      jsonb_build_object('type', 'new_order', 'orderId', o.id)
    );
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.order_items_new_order_push() FROM public, anon, authenticated;
-- Los disparadores por sentencia corren por nombre: «zz» va después de order_items_resync_total (total ya correcto).
DROP TRIGGER IF EXISTS order_items_zz_new_order_push ON public.order_items;
CREATE TRIGGER order_items_zz_new_order_push AFTER INSERT ON public.order_items
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.order_items_new_order_push();

-- ---------- Formularios web sin sesión: tope de envíos ----------
CREATE OR REPLACE FUNCTION public.web_forms_limit() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  last_hour int;
  same_email int;
BEGIN
  EXECUTE format(
    'SELECT count(*) FILTER (WHERE created_at > now() - interval ''1 hour''), count(*) FILTER (WHERE lower(email) = lower($1))
       FROM public.%I WHERE created_at > now() - interval ''1 day''', TG_TABLE_NAME)
    INTO last_hour, same_email USING NEW.email;
  -- shortcut: tope global por hora; si un programa lo llena, bloquea también a la gente real. Entonces: captcha en la web.
  IF last_hour >= 100 OR same_email >= 3 THEN
    RAISE EXCEPTION 'Recibimos demasiadas solicitudes. Inténtalo más tarde';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.web_forms_limit() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS pre_registrations_limit ON public.pre_registrations;
CREATE TRIGGER pre_registrations_limit BEFORE INSERT ON public.pre_registrations
  FOR EACH ROW EXECUTE FUNCTION public.web_forms_limit();
DROP TRIGGER IF EXISTS account_deletion_requests_limit ON public.account_deletion_requests;
CREATE TRIGGER account_deletion_requests_limit BEFORE INSERT ON public.account_deletion_requests
  FOR EACH ROW EXECUTE FUNCTION public.web_forms_limit();

-- ---------- La ficha propia ----------
-- Las apps nuevas la leen por aquí, para poder cerrar después las columnas privadas de `users` (supabase/pendientes/).
CREATE OR REPLACE FUNCTION public.my_profile() RETURNS SETOF public.users
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT * FROM public.users WHERE id = auth.uid() $$;
REVOKE ALL ON FUNCTION public.my_profile() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_profile() TO authenticated;
