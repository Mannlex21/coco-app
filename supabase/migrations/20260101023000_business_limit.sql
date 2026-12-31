-- Cada cuenta registra hasta 2 negocios. Las que ya tienen más los conservan; solo no pueden registrar otro.
-- Las excepciones (y a futuro la suscripción) son filas en business_limits. El SQL directo (sin usuario) no tiene tope.
CREATE TABLE IF NOT EXISTS public.business_limits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  max_businesses int NOT NULL CHECK (max_businesses >= 0)
);
-- Sin políticas: nadie se sube su propio tope desde la app.
ALTER TABLE public.business_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.business_limits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.max_businesses(p_owner uuid) RETURNS int
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT coalesce((SELECT max_businesses FROM public.business_limits WHERE user_id = p_owner), 2) $$;

CREATE OR REPLACE FUNCTION public.businesses_limit() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  tope int := public.max_businesses(NEW."ownerId");
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  -- Dos registros a la vez no pueden colarse juntos.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."ownerId"::text, 0));
  IF (SELECT count(*) FROM public.businesses WHERE "ownerId" = NEW."ownerId") >= tope THEN
    RAISE EXCEPTION 'Tu cuenta admite hasta % negocios', tope;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS businesses_limit ON public.businesses;
CREATE TRIGGER businesses_limit
  BEFORE INSERT ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_limit();
