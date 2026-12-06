-- Horario y pausa por repartidor propio + modo independiente.
--  * business_drivers.paused: el dueno pausa al repartidor sin borrarlo.
--  * business_drivers.schedule: {"days":[0..6],"start":"HH:MM","end":"HH:MM"} (0 = domingo,
--    end < start cruza la medianoche). NULL = sin horario fijo (siempre en turno).
--  * driver_availability.independent_mode: el repartidor propio acepta ofertas de otros negocios.
--    Solo cuenta fuera de turno: se evalua al buscar, asi que al empezar el turno se desactiva solo.
-- En turno = vinculo activo, sin pausa y dentro de su horario.

ALTER TABLE public.business_drivers
  ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS schedule jsonb;
ALTER TABLE public.driver_availability
  ADD COLUMN IF NOT EXISTS independent_mode boolean NOT NULL DEFAULT false;

-- Zona horaria con la que se leen los horarios (un solo lugar para cambiarla).
CREATE OR REPLACE FUNCTION public.app_timezone() RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT 'America/Mexico_City'::text $$;

CREATE OR REPLACE FUNCTION public.is_on_shift(p_schedule jsonb) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = ''
  AS $$
  WITH n AS (SELECT now() AT TIME ZONE public.app_timezone() AS t),
  x AS (
    SELECT extract(dow FROM t)::int AS dow,
           (extract(dow FROM t)::int + 6) % 7 AS prev,
           t::time AS tm,
           (p_schedule->>'start')::time AS s,
           (p_schedule->>'end')::time AS e
    FROM n
  )
  SELECT p_schedule IS NULL OR (
    SELECT CASE WHEN s < e
      THEN p_schedule->'days' @> to_jsonb(dow) AND tm >= s AND tm < e
      ELSE (p_schedule->'days' @> to_jsonb(dow) AND tm >= s)
        OR (p_schedule->'days' @> to_jsonb(prev) AND tm < e)
    END FROM x)
$$;

CREATE OR REPLACE FUNCTION public.driver_on_shift(p_driver_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_drivers bd
    WHERE bd.driver_id = p_driver_id AND bd.status = 'active' AND NOT bd.paused
      AND public.is_on_shift(bd.schedule)
  )
$$;
REVOKE ALL ON FUNCTION public.driver_on_shift(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- El dueno edita pausa y horario ----------
CREATE OR REPLACE FUNCTION public.update_business_driver(
  p_link_id uuid, p_paused boolean, p_schedule jsonb
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
BEGIN
  SELECT business_id INTO biz FROM public.business_drivers WHERE id = p_link_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repartidor no encontrado';
  END IF;
  IF NOT public.is_business_owner(biz) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  IF p_schedule IS NOT NULL THEN
    IF jsonb_typeof(p_schedule->'days') <> 'array' OR jsonb_array_length(p_schedule->'days') = 0
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(p_schedule->'days') d WHERE d::int NOT BETWEEN 0 AND 6
       )
       OR (p_schedule->>'start')::time = (p_schedule->>'end')::time THEN
      RAISE EXCEPTION 'Horario no válido';
    END IF;
  END IF;
  UPDATE public.business_drivers SET paused = p_paused, schedule = p_schedule WHERE id = p_link_id;
END $$;
REVOKE ALL ON FUNCTION public.update_business_driver(uuid, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_business_driver(uuid, boolean, jsonb) TO authenticated;

-- ---------- Propios: en linea, sin pausa y dentro de horario ----------
CREATE OR REPLACE FUNCTION public.pick_auto_driver(p_business_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT bd.driver_id
  FROM public.business_drivers bd
  JOIN public.driver_availability a ON a.driver_id = bd.driver_id AND a.is_online
  WHERE bd.business_id = p_business_id AND bd.status = 'active'
    AND NOT bd.paused AND public.is_on_shift(bd.schedule)
  ORDER BY
    (SELECT count(*) FROM public.orders o
      WHERE o.driver_id = bd.driver_id AND o.status IN ('assigned', 'in_transit')),
    (SELECT max(o.updated_at) FROM public.orders o WHERE o.driver_id = bd.driver_id) NULLS FIRST,
    bd.accepted_at
  LIMIT 1
$$;

-- ---------- Independientes: en linea, libres y fuera de turno ----------
-- Un repartidor sin vinculos es independiente siempre; uno con vinculos solo si activo el modo
-- independiente y no esta en turno en ninguno de sus negocios.
DROP FUNCTION IF EXISTS public.available_independents(uuid);
CREATE OR REPLACE FUNCTION public.available_independents() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT u.id
  FROM public.users u
  JOIN public.driver_availability a ON a.driver_id = u.id AND a.is_online
  WHERE u.role = 'driver'
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.driver_id = u.id AND o.status IN ('assigned', 'in_transit')
    )
    AND NOT public.driver_on_shift(u.id)
    AND (
      a.independent_mode
      OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = u.id AND bd.status = 'active'
      )
    )
$$;
REVOKE ALL ON FUNCTION public.available_independents() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.delivery_cost, b.name AS business_name INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers (order_id, driver_id)
    SELECT p_order_id, d FROM public.available_independents() AS d
    ON CONFLICT DO NOTHING
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    'Pedido disponible',
    ord.business_name || ' · Envío $' || to_char(ord.delivery_cost, 'FM999990.00'),
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;
REVOKE ALL ON FUNCTION public.offer_to_independents(uuid) FROM PUBLIC, anon, authenticated;

-- Tomar una oferta exige seguir siendo elegible (en linea, libre, fuera de turno).
CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  driver_name text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede tomar pedidos';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND is_online
  ) THEN
    RAISE EXCEPTION 'Ponte en línea para tomar pedidos';
  END IF;
  IF public.driver_on_shift(auth.uid()) THEN
    RAISE EXCEPTION 'Estás en turno con tu negocio';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.business_drivers bd WHERE bd.driver_id = auth.uid() AND bd.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.driver_availability WHERE driver_id = auth.uid() AND independent_mode
  ) THEN
    RAISE EXCEPTION 'Activa el modo independiente para tomar pedidos de otros negocios';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Ya tienes un pedido en curso';
  END IF;

  SELECT o.business_id, o.status, o.driver_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.owner_id],
    'Repartidor asignado',
    driver_name || ' tomó el pedido',
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $$;

NOTIFY pgrst, 'reload schema';
