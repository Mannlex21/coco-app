-- Registro con Google. El proveedor no manda la metadata `role` que usa signUp, asi que la cuenta nueva
-- nace con el rol por defecto. La app que la abre lo reclama una sola vez, recien creada la cuenta.
--   * Solo cuentas de Google, creadas hace menos de 10 minutos y sin negocio ni pedidos propios.
--   * Solo client / driver / business: 'admin' nunca se puede reclamar.

CREATE OR REPLACE FUNCTION public.claim_google_role(p_role text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  au record;
BEGIN
  IF p_role NOT IN ('client', 'driver', 'business') THEN
    RAISE EXCEPTION 'Rol no permitido';
  END IF;
  SELECT created_at, raw_app_meta_data->>'provider' AS provider INTO au FROM auth.users WHERE id = auth.uid();
  IF NOT FOUND OR au.provider <> 'google' OR au.created_at < now() - interval '10 minutes' THEN
    RAISE EXCEPTION 'No puedes cambiar el rol de esta cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = auth.uid())
     OR EXISTS (SELECT 1 FROM public.orders WHERE client_id = auth.uid() OR driver_id = auth.uid()) THEN
    RAISE EXCEPTION 'No puedes cambiar el rol de esta cuenta';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.users SET role = p_role WHERE id = auth.uid() AND role IN ('client', 'driver', 'business');
  PERFORM set_config('coco.business_admin', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.claim_google_role(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_google_role(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
