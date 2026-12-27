-- Al eliminar la cuenta, sus pedidos se conservan sin nombre, teléfono ni dirección (así lo dice el aviso de privacidad).
-- No toca las cuentas eliminadas antes de esta migración. Sirve con las apps ya publicadas.
-- Reversible solo hacia adelante: los datos borrados no se recuperan.

CREATE OR REPLACE FUNCTION public.anonymize_client_orders(p_user uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  claims text := coalesce(current_setting('request.jwt.claims', true), '');
  claim_sub text := coalesce(current_setting('request.jwt.claim.sub', true), '');
BEGIN
  -- Sin sesión las guardas de pedidos dejan pasar: es un cambio del sistema, no algo que el usuario escriba.
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Primero el pedido: en un mandado que sale de casa del cliente, el origen también es su dirección.
  UPDATE public.orders o SET
    client_name = 'Usuario eliminado', client_phone = NULL,
    delivery_address_text = 'Dirección eliminada', delivery_location = '{"lat":0,"lng":0}'::jsonb,
    delivery_reference = NULL, delivered_location = NULL, route_snapshot = NULL,
    pickup_address = CASE WHEN s.mine THEN 'Dirección eliminada' ELSE o.pickup_address END,
    pickup_location = CASE WHEN s.mine THEN NULL ELSE o.pickup_location END
  FROM (
    SELECT x.id, EXISTS (
      SELECT 1 FROM public.errand_stops e WHERE e.order_id = x.id AND e.place = 'client' AND e.address = x.pickup_address
    ) AS mine
    FROM public.orders x WHERE x.client_id = p_user
  ) s
  WHERE o.id = s.id;

  UPDATE public.errand_stops e SET address = 'Dirección eliminada', location = NULL
  FROM public.orders o WHERE o.id = e.order_id AND o.client_id = p_user AND e.place = 'client';

  PERFORM set_config('request.jwt.claims', claims, true);
  PERFORM set_config('request.jwt.claim.sub', claim_sub, true);
END $$;
REVOKE ALL ON FUNCTION public.anonymize_client_orders(uuid) FROM public, anon, authenticated;

-- Borrar la cuenta: igual que antes, y al final anonimiza sus pedidos.
CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  keep_auth boolean;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.status IN ('pending', 'accepted', 'assigned', 'in_transit')
      AND (o.client_id = uid OR o.driver_id = uid
           OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid))
  ) THEN
    RAISE EXCEPTION 'Tienes pedidos en curso. Termínalos antes de eliminar tu cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid AND coalesce("weeklyDebt", 0) > 0) THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  IF public.billing_balance(NULL, uid) > 0 THEN
    RAISE EXCEPTION 'Tienes un adeudo pendiente con la plataforma. Liquídalo antes de eliminar tu cuenta';
  END IF;

  IF public.account_cash_to_hand(uid) > 0 THEN
    RAISE EXCEPTION 'Tienes efectivo de pedidos que el negocio no ha confirmado. Entrégalo y pide que lo confirme';
  END IF;
  IF public.account_refunds_pending(uid) > 0 THEN
    RAISE EXCEPTION 'Tienes apartados por devolver a tus clientes. Devuélvelos antes de eliminar tu cuenta';
  END IF;

  PERFORM set_config('coco.business_admin', 'on', true);

  -- Negocios: sin pedidos se borran; con pedidos se desactivan y se despersonalizan.
  DELETE FROM public.products
  WHERE business_id IN (
    SELECT b.id FROM public.businesses b
    WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id));
  DELETE FROM public.businesses b
  WHERE b."ownerId" = uid AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id);
  UPDATE public.businesses
  SET status = 'inactive', "isOpen" = false, "autoSchedule" = false,
      "autoAssignDrivers" = false, "autoAssignIndependents" = false,
      phone = '', description = NULL, "logoUrl" = NULL, "coverUrl" = NULL
  WHERE "ownerId" = uid;

  -- Datos propios de la cuenta
  DELETE FROM public.push_tokens WHERE user_id = uid;
  DELETE FROM public.user_addresses WHERE user_id = uid;
  DELETE FROM public.business_drivers WHERE driver_id = uid;
  DELETE FROM public.driver_link_codes WHERE driver_id = uid;
  DELETE FROM public.driver_availability WHERE driver_id = uid;
  DELETE FROM public.driver_vehicles WHERE driver_id = uid;
  DELETE FROM public.driver_payment_info WHERE driver_id = uid;
  DELETE FROM public.order_offers WHERE driver_id = uid;
  DELETE FROM public.code_redeem_attempts WHERE user_id = uid;

  keep_auth := EXISTS (SELECT 1 FROM public.orders WHERE client_id = uid OR driver_id = uid)
            OR EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = uid);

  IF keep_auth THEN
    UPDATE public.users
    SET name = 'Usuario eliminado', phone = NULL, email = NULL, avatar_url = NULL, fcm_token = NULL,
        last_active_business_id = NULL, status = 'suspended',
        notification_prefs = '{}'::jsonb, updated_at = now()
    WHERE id = uid;
    DELETE FROM auth.identities WHERE user_id = uid;
    DELETE FROM auth.sessions WHERE user_id = uid;
    UPDATE auth.users
    SET email = 'eliminado-' || uid || '@eliminado.invalid', phone = NULL,
        encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
        banned_until = 'infinity', updated_at = now()
    WHERE id = uid;
  ELSE
    DELETE FROM public.users WHERE id = uid;
    DELETE FROM auth.users WHERE id = uid;
  END IF;

  PERFORM public.anonymize_client_orders(uid);
  PERFORM set_config('coco.business_admin', 'off', true);
END $function$;

-- La copia del recorrido lleva la casa del cliente: el sistema (sin sesión) puede borrarla, no cambiarla.
CREATE OR REPLACE FUNCTION public.orders_route_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  trail jsonb;
  stops jsonb;
BEGIN
  -- La copia solo se escribe al entregar: ningún otro cambio la toca.
  IF NOT (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND NEW.driver_id IS NOT NULL) THEN
    IF auth.uid() IS NOT NULL OR NEW.route_snapshot IS NOT NULL THEN
      NEW.route_snapshot := OLD.route_snapshot;
    END IF;
    RETURN NEW;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_array(c.lng, c.lat) ORDER BY c.created_at), '[]'::jsonb) INTO trail
  FROM (
    SELECT k.lat, k.lng, k.created_at,
           row_number() OVER (ORDER BY k.created_at) AS rn,
           count(*) OVER () AS n
    FROM public.order_location_crumbs k
    WHERE k.order_id = NEW.id AND k.created_at >= coalesce(NEW.assigned_at, '-infinity')
  ) c
  WHERE (c.rn - 1) % greatest(1, ceil(c.n / 300.0)::int) = 0 OR c.rn = c.n;

  IF EXISTS (SELECT 1 FROM public.orders x WHERE x.driver_id = NEW.driver_id AND x.id <> NEW.id
               AND x.assigned_at <= now()
               AND coalesce(x.delivered_at, x.auto_closed_at,
                            CASE WHEN x.status IN ('assigned', 'in_transit') THEN now() ELSE x.updated_at END) > NEW.assigned_at) THEN
    trail := '[]'::jsonb;
  END IF;

  IF NEW.kind = 'errand' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('place', s.place, 'done', true, 'location', s.location) ORDER BY s.position), '[]'::jsonb)
    INTO stops FROM public.errand_stops s WHERE s.order_id = NEW.id;
  ELSE
    stops := '[]'::jsonb;
    IF public.geo_valid(NEW.pickup_location) THEN
      stops := stops || jsonb_build_array(jsonb_build_object('place', 'place', 'done', true, 'location', NEW.pickup_location));
    END IF;
    IF public.geo_valid(NEW.delivery_location) THEN
      stops := stops || jsonb_build_array(jsonb_build_object('place', 'client', 'done', true, 'location', NEW.delivery_location));
    END IF;
  END IF;

  NEW.route_snapshot := CASE WHEN jsonb_array_length(trail) > 1 OR jsonb_array_length(stops) > 0
    THEN jsonb_build_object('trail', trail, 'stops', stops) END;
  RETURN NEW;
END $function$;
