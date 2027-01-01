-- El aviso para la app de negocios lleva el nombre del negocio; el del cliente no.
BEGIN;
DO $$
DECLARE
  own uuid := gen_random_uuid();
  biz uuid;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (own, own || '@t.test', '{"name":"Prueba"}');
  INSERT INTO public.businesses ("ownerId", name, address, phone) VALUES (own, 'Uno', 'Calle 1', '7830000000')
    RETURNING id INTO biz;
  PERFORM public.send_push(ARRAY[own], 'Nuevo pedido', 'x', jsonb_build_object('type', 'business_warning', 'businessId', biz));
  ASSERT (SELECT title FROM public.user_notifications WHERE user_id = own) = 'Nuevo pedido · Uno', 'falta el negocio';
  DELETE FROM public.user_notifications WHERE user_id = own;
  PERFORM public.send_push(ARRAY[own], 'Pedido aceptado', 'x', jsonb_build_object('type', 'order_confirmed', 'businessId', biz));
  ASSERT (SELECT title FROM public.user_notifications WHERE user_id = own) = 'Pedido aceptado', 'el cliente no lleva negocio';
END $$;
ROLLBACK;
