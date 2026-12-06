-- Correcciones a 1800:
--  * La bandera coco.business_admin se limpia al terminar (antes duraba toda la transaccion).
--  * Eliminar cuenta borra tambien los pedidos y productos del negocio: orders.business_id es
--    NO ACTION y products.business_id no tiene llave foranea, asi que no caian en cascada.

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

  IF p_active THEN
    IF biz.status <> 'inactive' THEN
      RETURN;
    END IF;
    PERFORM set_config('coco.business_admin', 'on', true);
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
    PERFORM set_config('coco.business_admin', 'on', true);
    UPDATE public.businesses
    SET status = 'inactive', "deactivatedFrom" = biz.status, "isOpen" = false
    WHERE id = p_business_id;
  END IF;
  PERFORM set_config('coco.business_admin', 'off', true);
END $$;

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
  DELETE FROM public.orders WHERE business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid);
  DELETE FROM public.products WHERE business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = uid);
  DELETE FROM public.businesses WHERE "ownerId" = uid;
  DELETE FROM public.users WHERE id = uid;
  DELETE FROM auth.users WHERE id = uid;
  PERFORM set_config('coco.business_admin', 'off', true);
END $$;

NOTIFY pgrst, 'reload schema';
