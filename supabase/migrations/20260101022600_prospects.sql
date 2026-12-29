-- Control de visitas del administrador (diseno/prospectos): lugares anotados a mano. No tiene liga con los negocios.
CREATE TABLE IF NOT EXISTS public.prospects (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  category_id  text NOT NULL REFERENCES public.business_categories(id),
  location     jsonb NOT NULL CHECK (public.geo_valid(location)),
  status       text NOT NULL DEFAULT 'visited' CHECK (status IN ('pending', 'visited', 'accepted', 'declined')),
  contact_name text CHECK (char_length(contact_name) <= 80),
  phone        text CHECK (phone ~ '^[0-9]{10}$'),
  return_on    date,
  note         text CHECK (char_length(note) <= 500),
  visited_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- La fecha de la visita se pone sola la primera vez que deja de estar «por visitar».
CREATE OR REPLACE FUNCTION public.prospects_visited() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  NEW.visited_at := CASE
    WHEN NEW.status = 'pending' THEN NULL
    WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.visited_at, now())
    ELSE now()
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS prospects_visited ON public.prospects;
CREATE TRIGGER prospects_visited BEFORE INSERT OR UPDATE ON public.prospects
  FOR EACH ROW EXECUTE FUNCTION public.prospects_visited();

ALTER TABLE public.prospects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prospects FROM anon;
DROP POLICY IF EXISTS prospects_admin ON public.prospects;
CREATE POLICY prospects_admin ON public.prospects FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

NOTIFY pgrst, 'reload schema';
