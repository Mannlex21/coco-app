-- La asignacion automatica a repartidores propios solo considera a los que estan "En linea"
-- (driver_availability). Entre ellos sigue eligiendo al de menos pedidos en curso.
CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  JOIN public.driver_availability a ON a.driver_id = bd.driver_id AND a.is_online
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

NOTIFY pgrst, 'reload schema';
