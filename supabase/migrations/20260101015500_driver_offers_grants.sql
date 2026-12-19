-- La 15400 recreo driver_offers sin sus permisos (quedaba ejecutable sin sesion): se restauran.
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;
