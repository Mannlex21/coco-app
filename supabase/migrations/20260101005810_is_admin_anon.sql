-- is_admin() solo mira auth.uid(): sin sesion devuelve false. Las politicas que la usan hacian que
-- una consulta anonima a orders (u otras tablas) fallara con "permission denied for function is_admin"
-- en lugar de devolver vacio.
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon;
