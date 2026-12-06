-- Eliminar cuenta con historial.
-- Antes se rechazaba si la cuenta tenia pedidos como cliente o repartidor. Ahora:
--  * Sin historial: se borra todo (negocios, catalogo, perfil y acceso), como antes.
--  * Con historial (pedidos como cliente/repartidor, o negocios con pedidos): los pedidos se
--    conservan para quienes participaron en ellos, y la cuenta se ANONIMIZA: se pierden nombre,
--    telefono, correo, foto y accesos; el acceso queda bloqueado. Los negocios con pedidos quedan
--    desactivados, sin telefono ni imagenes; los que no tienen pedidos se borran.
-- Siguen impidiendo la baja: pedidos en curso (como dueno, cliente o repartidor) y adeudo.

CREATE OR REPLACE FUNCTION public.delete_my_account() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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

  PERFORM set_config('coco.business_admin', 'off', true);
END $$;

NOTIFY pgrst, 'reload schema';
