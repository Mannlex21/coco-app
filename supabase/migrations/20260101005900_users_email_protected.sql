-- El correo de public.users es copia del de auth.users (lo escribe handle_new_user). Un usuario podia
-- cambiarlo con un PATCH directo y quedar con un correo distinto al de su acceso, que es lo que ven el
-- admin y los negocios. Ahora se conserva el valor existente. La baja de cuenta (coco.business_admin = on)
-- si puede limpiarlo.
CREATE OR REPLACE FUNCTION public.protect_user_privileged_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'role y status no pueden modificarse desde el cliente';
    END IF;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END $$;
