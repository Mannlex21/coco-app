-- Perfil y negocio:
--  * prepTimeMinutes / minOrder: tiempo de preparacion estimado y pedido minimo del negocio.
--  * Preferencias de notificacion por usuario (send_push las respeta).
--  * Proteccion de campos sensibles del negocio (estado, plan, cobros, calificacion): el dueno
--    ya no puede cambiarlos con un UPDATE directo; el estado se cambia por set_business_active.
--  * Estados no operativos (suspended / inactive): el negocio no puede estar abierto.
--  * Desactivar / reactivar negocio y eliminar la cuenta propia.

-- ---------- Negocio: preparacion y pedido minimo ----------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS "prepTimeMinutes" integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS "minOrder" numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "deactivatedFrom" text;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_prep_time_check CHECK ("prepTimeMinutes" BETWEEN 5 AND 180),
  ADD CONSTRAINT businesses_min_order_check CHECK ("minOrder" >= 0);

-- El pedido debe alcanzar el minimo y el negocio estar operativo.
CREATE OR REPLACE FUNCTION public.orders_check_business() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
BEGIN
  SELECT status, "minOrder" INTO biz FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF biz.status IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;
  IF NEW.subtotal < biz."minOrder" THEN
    RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz."minOrder", 'FM999990.00');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS orders_check_business ON public.orders;
CREATE TRIGGER orders_check_business
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_check_business();

-- ---------- Proteccion de campos sensibles y estados no operativos ----------
-- Quien pasa por la API como usuario (auth.uid() no nulo) no puede tocar estos campos; el SQL
-- directo, los cron y las funciones que activan coco.business_admin si pueden.
CREATE OR REPLACE FUNCTION public.businesses_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending_approval';
      NEW.plan := 'free';
      NEW."weeklyDebt" := 0;
      NEW."platformFee" := 0;
      NEW.rating := 0;
      NEW."totalOrders" := 0;
      NEW."deactivatedFrom" := NULL;
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW."platformFee" IS DISTINCT FROM OLD."platformFee"
       OR NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt"
       OR NEW."lastPaymentDate" IS DISTINCT FROM OLD."lastPaymentDate"
       OR NEW."paymentDeadline" IS DISTINCT FROM OLD."paymentDeadline"
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW."totalOrders" IS DISTINCT FROM OLD."totalOrders"
       OR NEW."deactivatedFrom" IS DISTINCT FROM OLD."deactivatedFrom"
       OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
      RAISE EXCEPTION 'No puedes modificar ese dato del negocio';
    END IF;
  END IF;

  -- Un negocio suspendido o desactivado no puede estar abierto.
  IF NEW.status IN ('suspended', 'inactive') THEN
    NEW."isOpen" := false;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS businesses_guard ON public.businesses;
CREATE TRIGGER businesses_guard
  BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_guard();

-- El abrir/cerrar automatico respeta el estado.
CREATE OR REPLACE FUNCTION public.businesses_sync_open() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW."autoSchedule" AND NEW.status NOT IN ('suspended', 'inactive') THEN
    NEW."isOpen" := public.within_opening_hours(NEW."openingHours", NEW.timezone);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.apply_opening_schedule() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.businesses b
  SET "isOpen" = public.within_opening_hours(b."openingHours", b.timezone)
  WHERE b."autoSchedule" AND b.status NOT IN ('suspended', 'inactive')
    AND public.within_opening_hours(b."openingHours", b.timezone)
        <> public.within_opening_hours(b."openingHours", b.timezone, now() - interval '1 minute')
$$;

-- Un dueno no borra su negocio directamente si tiene pedidos en curso o adeudo.
CREATE OR REPLACE FUNCTION public.businesses_guard_delete() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Desactiva el negocio o elimina tu cuenta desde el perfil';
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS businesses_guard_delete ON public.businesses;
CREATE TRIGGER businesses_guard_delete
  BEFORE DELETE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_guard_delete();

-- ---------- Desactivar / reactivar ----------
CREATE OR REPLACE FUNCTION public.set_business_active(p_business_id uuid, p_active boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz public.businesses;
BEGIN
  SELECT * INTO biz FROM public.businesses WHERE id = p_business_id FOR UPDATE;
  IF NOT FOUND OR biz."ownerId" <> auth.uid() THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF biz.status = 'suspended' THEN
    RAISE EXCEPTION 'El negocio está suspendido';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);
  IF p_active THEN
    IF biz.status <> 'inactive' THEN
      RETURN;
    END IF;
    UPDATE public.businesses
    SET status = coalesce("deactivatedFrom", 'active'), "deactivatedFrom" = NULL
    WHERE id = p_business_id;
  ELSE
    IF biz.status = 'inactive' THEN
      RETURN;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.orders
      WHERE business_id = p_business_id AND status IN ('pending', 'accepted', 'assigned', 'in_transit')
    ) THEN
      RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de desactivar el negocio';
    END IF;
    UPDATE public.businesses
    SET status = 'inactive', "deactivatedFrom" = biz.status, "isOpen" = false
    WHERE id = p_business_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_business_active(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_business_active(uuid, boolean) TO authenticated;

-- ---------- Eliminar la propia cuenta ----------
-- Borra los negocios del usuario (con su catalogo y pedidos), su perfil y su acceso.
-- Se rechaza con pedidos en curso, adeudo, o historial como cliente o repartidor.
CREATE OR REPLACE FUNCTION public.delete_my_account() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
    WHERE b."ownerId" = uid AND o.status IN ('pending', 'accepted', 'assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid AND coalesce("weeklyDebt", 0) > 0) THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders WHERE client_id = uid OR driver_id = uid) THEN
    RAISE EXCEPTION 'Esta cuenta tiene pedidos como cliente o repartidor y no se puede eliminar desde aquí';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);
  DELETE FROM public.businesses WHERE "ownerId" = uid;
  DELETE FROM public.users WHERE id = uid;
  DELETE FROM auth.users WHERE id = uid;
END $$;
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- ---------- Preferencias de notificacion ----------
-- Claves = data->>'type' de los avisos. Un tipo sin clave (ofertas, repartidor asignado...) siempre se envia.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS notification_prefs jsonb NOT NULL DEFAULT
    '{"new_order": true, "order_reminder": true, "order_cancelled": true, "order_expired": true}'::jsonb;

CREATE OR REPLACE FUNCTION public.send_push(
  p_user_ids uuid[], p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
  recipients uuid[];
BEGIN
  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';

  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Push no configurado: faltan push_function_url / push_function_secret en Vault';
    RETURN;
  END IF;

  SELECT coalesce(array_agg(u.id), ARRAY[]::uuid[]) INTO recipients
  FROM public.users u
  WHERE u.id = ANY (p_user_ids)
    AND coalesce((u.notification_prefs ->> (p_data ->> 'type'))::boolean, true);
  IF cardinality(recipients) = 0 THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := jsonb_build_object(
      'user_ids', to_jsonb(recipients), 'title', p_title, 'body', p_body, 'data', p_data
    )
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'send_push fallo: %', SQLERRM;
END $$;

NOTIFY pgrst, 'reload schema';
