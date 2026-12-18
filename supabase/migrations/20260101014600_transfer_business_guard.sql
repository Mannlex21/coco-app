-- El guardián de negocios solo deja cambiar el dueño a operaciones de administración.
CREATE OR REPLACE FUNCTION public.app_admin_transfer_business(p_business uuid, p_email text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  target record;
  o record;
  n integer := 0;
BEGIN
  PERFORM public.assert_admin();
  SELECT id, name, "ownerId" AS owner_id INTO biz FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  SELECT id, role, status INTO target FROM public.users WHERE lower(email) = lower(btrim(p_email));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No hay una cuenta con ese correo: pide que se registre primero';
  END IF;
  IF target.id = biz.owner_id THEN
    RAISE EXCEPTION 'Esa cuenta ya es la dueña del negocio';
  END IF;
  IF target.role = 'admin' OR target.status = 'suspended' THEN
    RAISE EXCEPTION 'Esa cuenta no puede tener negocios';
  END IF;
  -- El dinero apartado lo cobró el dueño anterior: hay que resolverlo antes.
  IF EXISTS (SELECT 1 FROM public.orders WHERE business_id = p_business AND (
       deposit_refund = 'pending'
       OR (deposit_paid_at IS NOT NULL AND status IN ('pending', 'accepted', 'assigned', 'in_transit')))) THEN
    RAISE EXCEPTION 'Hay apartados o anticipos cobrados sin entregar o devolver: resuélvelos antes de transferir';
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (target.id, 'business') ON CONFLICT DO NOTHING;

  PERFORM set_config('coco.transit_resolve', 'on', true);
  FOR o IN
    UPDATE public.orders SET status = 'cancelled', cancelled_by = 'system', cancellation_reason = 'El negocio cambió de dueño'
    WHERE business_id = p_business AND status IN ('pending', 'accepted', 'assigned', 'in_transit')
    RETURNING id, client_id
  LOOP
    n := n + 1;
    PERFORM public.send_push(ARRAY[o.client_id], 'Pedido cancelado', biz.name || ' canceló tu pedido por un cambio de administración.',
      jsonb_build_object('type', 'order_cancelled_by_business', 'orderId', o.id));
  END LOOP;
  PERFORM set_config('coco.transit_resolve', 'off', true);

  DELETE FROM public.business_payment_info WHERE business_id = p_business;
  DELETE FROM public.business_staff WHERE business_id = p_business;
  DELETE FROM public.business_drivers WHERE business_id = p_business;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET "ownerId" = target.id, "isOpen" = false, "autoSchedule" = false, "updatedAt" = now()
  WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);

  PERFORM public.send_push(ARRAY[target.id], 'Ya eres dueño de ' || biz.name,
    'Revisa tus datos de pago y abre el negocio cuando quieras.', jsonb_build_object('type', 'business_status'));
  PERFORM public.admin_log('transfer_business', 'business', p_business::text,
    jsonb_build_object('from', biz.owner_id, 'to', target.id, 'cancelled_orders', n));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_transfer_business(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_transfer_business(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
