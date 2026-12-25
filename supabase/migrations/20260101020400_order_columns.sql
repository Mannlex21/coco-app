-- El candado de pedidos enumeraba lo prohibido: el resto quedaba abierto (p. ej. marcar el envío como patrocinado por
-- Coco). Desde la sesión de un usuario solo se escriben estas columnas; lo demás lo ponen disparadores y funciones de la
-- base. Son las que escriben las apps publicadas. Una columna nueva nace protegida.
REVOKE UPDATE ON public.orders FROM anon, authenticated;
GRANT UPDATE (status, driver_id, cancellation_reason) ON public.orders TO authenticated;
