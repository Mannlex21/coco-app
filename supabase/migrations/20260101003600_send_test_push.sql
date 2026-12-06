-- Aviso de prueba: cada usuario puede mandarse uno a si mismo para comprobar que las
-- notificaciones push funcionan de punta a punta (token, Firebase, funcion send-push).
-- Devuelve cuantos dispositivos tiene registrados; con 0 no hay a quien mandarlo.
CREATE OR REPLACE FUNCTION public.send_test_push() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  devices integer;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;
  SELECT count(*) INTO devices FROM public.push_tokens WHERE user_id = uid;
  IF devices > 0 THEN
    PERFORM public.send_push(
      ARRAY[uid],
      'Notificación de prueba',
      'Si ves este aviso, las notificaciones de Coco funcionan en este dispositivo.',
      jsonb_build_object('type', 'test')
    );
  END IF;
  RETURN devices;
END $$;
REVOKE ALL ON FUNCTION public.send_test_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_test_push() TO authenticated;

NOTIFY pgrst, 'reload schema';
