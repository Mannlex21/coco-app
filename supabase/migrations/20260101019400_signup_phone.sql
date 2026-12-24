-- El alta con correo pide nombre y celular: el celular de la metadata se copia a `users` junto con el nombre.
-- Rollback: restaurar handle_new_user de 20260101011900.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  meta_role text := NEW.raw_user_meta_data->>'role';
  is_google boolean := coalesce(NEW.raw_app_meta_data->>'provider', '') = 'google';
  -- La metadata la manda el cliente: solo se acepta un celular de 10 dígitos.
  meta_phone text := CASE WHEN NEW.raw_user_meta_data->>'phone' ~ '^[0-9]{10}$' THEN NEW.raw_user_meta_data->>'phone' END;
BEGIN
  INSERT INTO public.users (id, email, name, phone, avatar_url, role)
  VALUES (
    NEW.id, NEW.email,
    CASE WHEN is_google THEN coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name')
         ELSE NEW.raw_user_meta_data->>'name' END,
    meta_phone,
    CASE WHEN is_google THEN coalesce(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture') END,
    CASE WHEN meta_role IN ('client', 'driver', 'business') THEN meta_role ELSE 'business' END
  );
  -- Registro con correo: el rol viene en la metadata. Con Google no viene y lo reclama la app (ensure_my_role).
  IF meta_role IN ('client', 'driver', 'business') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, meta_role);
  END IF;
  RETURN NEW;
END;
$$;
