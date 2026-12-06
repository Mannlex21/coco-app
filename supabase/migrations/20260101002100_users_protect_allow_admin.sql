-- protect_user_privileged_columns: las funciones internas (coco.business_admin = on),
-- como delete_my_account, si pueden cambiar status.
CREATE OR REPLACE FUNCTION public.protect_user_privileged_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND coalesce(current_setting('coco.business_admin', true), '') <> 'on'
     AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'role y status no pueden modificarse desde el cliente';
  END IF;
  RETURN NEW;
END;
$$;
