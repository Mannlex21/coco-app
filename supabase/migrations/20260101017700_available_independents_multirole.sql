-- Una cuenta con varios roles (p. ej. entró con Apple como cliente y luego se aprobó como repartidor) conserva
-- users.role = 'client' como rol principal. available_independents seguía mirando ese campo y la dejaba fuera de las
-- ofertas y del aviso «hay repartidores». Ahora pregunta has_role (rol de repartidor activo y cuenta no suspendida).
CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  JOIN public.driver_presence pr ON pr.driver_id = u.id
    AND pr.last_seen_at > now() - public.driver_presence_ttl()
  WHERE public.has_role(u.id, 'driver')
    AND NOT public.driver_on_shift(u.id)
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;
