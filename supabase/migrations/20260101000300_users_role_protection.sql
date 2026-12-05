-- El rol se toma de la metadata de signUp (solo valores permitidos) y no puede
-- cambiarse ni escalarse desde el cliente; role/status solo los cambia service_role.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  meta_role text := NEW.raw_user_meta_data->>'role';
BEGIN
  INSERT INTO public.users (id, email, name, role)
  VALUES (
    NEW.id, NEW.email, NEW.raw_user_meta_data->>'name',
    CASE WHEN meta_role IN ('client', 'driver', 'business') THEN meta_role ELSE 'business' END
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_user_privileged_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'role y status no pueden modificarse desde el cliente';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_user_privileged_columns ON public.users;
CREATE TRIGGER protect_user_privileged_columns
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_privileged_columns();
