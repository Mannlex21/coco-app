-- Limite de intentos fallidos al canjear codigos de repartidor: maximo 5 en 15 minutos por
-- usuario; pasado el limite, se bloquea hasta que el intento mas viejo salga de la ventana.
-- Un codigo invalido NO lanza error (devuelve NULL) porque una excepcion revertiria el
-- registro del intento; el cliente lo traduce a "Código inválido o vencido".

CREATE TABLE IF NOT EXISTS public.code_redeem_attempts (
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS code_redeem_attempts_user_idx ON public.code_redeem_attempts (user_id, attempted_at);
ALTER TABLE public.code_redeem_attempts ENABLE ROW LEVEL SECURITY; -- sin politicas: solo la funcion escribe
REVOKE ALL ON public.code_redeem_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.invite_driver_by_code(p_business_id uuid, p_code text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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
END $$;

NOTIFY pgrst, 'reload schema';
