-- Borrar una cuenta en Authentication > Users fallaba ("Database error deleting user"): public.users.id
-- referenciaba auth.users(id) sin ON DELETE CASCADE, y handle_new_user siempre crea esa fila.
-- Con CASCADE se borra el perfil junto con la cuenta. Las tablas con datos reales (orders, etc.) siguen
-- referenciando auth.users sin cascada, asi que una cuenta con pedidos NO se puede borrar por accidente.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_id_fkey;
ALTER TABLE public.users
  ADD CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
