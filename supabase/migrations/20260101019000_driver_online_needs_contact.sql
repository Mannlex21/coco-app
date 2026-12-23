-- Para estar En línea el repartidor necesita además nombre y teléfono: el negocio y el cliente lo contactan con ellos.
CREATE OR REPLACE FUNCTION public.driver_has_contact(p_name text, p_phone text) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT coalesce(btrim(p_name), '') <> '' AND length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
$$;

CREATE OR REPLACE FUNCTION public.driver_contact_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_online AND NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = NEW.driver_id AND public.driver_has_contact(u.name, u.phone)
  ) THEN
    RAISE EXCEPTION 'Completa tu nombre y teléfono en Perfil → Editar perfil para ponerte En línea';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_contact_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS driver_contact_guard ON public.driver_availability;
CREATE TRIGGER driver_contact_guard BEFORE INSERT OR UPDATE ON public.driver_availability
  FOR EACH ROW EXECUTE FUNCTION public.driver_contact_guard();

-- Si borra cualquiera de los dos estando En línea, pasa a fuera de línea.
CREATE OR REPLACE FUNCTION public.users_driver_contact_offline() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.driver_has_contact(NEW.name, NEW.phone) THEN
    UPDATE public.driver_availability SET is_online = false WHERE driver_id = NEW.id AND is_online;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.users_driver_contact_offline() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS users_driver_contact_offline ON public.users;
CREATE TRIGGER users_driver_contact_offline AFTER UPDATE OF name, phone ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.users_driver_contact_offline();

-- Quien hoy está En línea sin esos datos pasa a fuera de línea.
UPDATE public.driver_availability a SET is_online = false
FROM public.users u
WHERE u.id = a.driver_id AND a.is_online AND NOT public.driver_has_contact(u.name, u.phone);

NOTIFY pgrst, 'reload schema';
