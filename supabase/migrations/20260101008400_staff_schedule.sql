-- Horario laboral del trabajador: el negocio fija cuándo puede trabajar con su cuenta de empleado.
-- business_staff.schedule: {"days":[0..6],"start":"HH:MM","end":"HH:MM"} en la zona del negocio (igual que los
-- repartidores); NULL = sin horario fijo. Fuera de horario el trabajador no tiene ningún permiso ni recibe avisos
-- del negocio (el dueño no se ve afectado).

ALTER TABLE public.business_staff ADD COLUMN IF NOT EXISTS schedule jsonb;

CREATE OR REPLACE FUNCTION public.is_business_member(bid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT public.is_business_owner(bid) OR EXISTS (
    SELECT 1 FROM public.business_staff s
    JOIN public.users u ON u.id = s.user_id
    JOIN public.businesses b ON b.id = s.business_id
    WHERE s.business_id = bid AND s.user_id = auth.uid() AND s.status = 'active'
      AND public.is_on_shift(s.schedule, b.timezone)
      AND coalesce(u.status, 'active') <> 'suspended' AND public.has_role(auth.uid(), 'business')
  )
$$;

CREATE OR REPLACE FUNCTION public.has_business_permission(bid uuid, perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT public.is_business_owner(bid) OR EXISTS (
    SELECT 1 FROM public.business_staff s
    JOIN public.users u ON u.id = s.user_id
    JOIN public.businesses b ON b.id = s.business_id
    WHERE s.business_id = bid AND s.user_id = auth.uid() AND s.status = 'active'
      AND (s.permissions ->> perm) = 'true'
      AND public.is_on_shift(s.schedule, b.timezone)
      AND coalesce(u.status, 'active') <> 'suspended' AND public.has_role(auth.uid(), 'business')
  )
$$;

CREATE OR REPLACE FUNCTION public.business_notify_targets(p_business uuid, p_topic text, p_fallback uuid DEFAULT NULL)
  RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN p_business IS NULL THEN CASE WHEN p_fallback IS NULL THEN ARRAY[]::uuid[] ELSE ARRAY[p_fallback] END
    ELSE coalesce((
      SELECT array_agg(DISTINCT t.x) FROM (
        SELECT b."ownerId" AS x FROM public.businesses b WHERE b.id = p_business
        UNION
        SELECT s.user_id FROM public.business_staff s JOIN public.businesses b ON b.id = s.business_id
        WHERE s.business_id = p_business AND s.status = 'active' AND (s.notify ->> p_topic) = 'true'
          AND public.is_on_shift(s.schedule, b.timezone)
          AND CASE WHEN p_topic = 'drivers'
                   THEN (s.permissions ->> 'drivers_manage') = 'true' OR (s.permissions ->> 'orders_assign') = 'true'
                   ELSE (s.permissions ->> 'orders_view') = 'true' END
      ) t WHERE t.x IS NOT NULL
    ), ARRAY[]::uuid[])
  END
$$;
REVOKE ALL ON FUNCTION public.business_notify_targets(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- El horario viaja con los permisos al guardar (el dueño decide ambos en la misma pantalla).
DROP FUNCTION IF EXISTS public.business_set_staff_access(uuid, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.business_set_staff_access(p_link_id uuid, p_permissions jsonb, p_notify jsonb, p_schedule jsonb DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link record;
  perm_keys constant text[] := ARRAY['orders_view','orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage',
    'client_report','catalog_view','catalog_edit','prices_edit','business_toggle','hours_edit','sales_view','reviews_view','drivers_manage'];
  notify_keys constant text[] := ARRAY['orders_new','orders_updates','drivers'];
  perms jsonb := coalesce(p_permissions, '{}'::jsonb);
  notif jsonb := coalesce(p_notify, '{}'::jsonb);
  k text;
BEGIN
  SELECT * INTO link FROM public.business_staff WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(link.business_id) THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;
  IF jsonb_typeof(perms) <> 'object' OR jsonb_typeof(notif) <> 'object' THEN
    RAISE EXCEPTION 'Permisos no válidos';
  END IF;
  IF p_schedule IS NOT NULL THEN
    IF jsonb_typeof(p_schedule) <> 'object' OR jsonb_typeof(p_schedule->'days') <> 'array' OR jsonb_array_length(p_schedule->'days') = 0
       OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_schedule->'days') d WHERE d !~ '^[0-6]$')
       OR coalesce(p_schedule->>'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR coalesce(p_schedule->>'end', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR (p_schedule->>'start')::time = (p_schedule->>'end')::time THEN
      RAISE EXCEPTION 'Horario no válido';
    END IF;
    p_schedule := jsonb_build_object('days', p_schedule->'days', 'start', p_schedule->>'start', 'end', p_schedule->>'end');
  END IF;
  FOR k IN SELECT jsonb_object_keys(perms) LOOP
    IF NOT (k = ANY (perm_keys)) OR jsonb_typeof(perms -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Permiso no válido: %', k;
    END IF;
  END LOOP;
  FOR k IN SELECT jsonb_object_keys(notif) LOOP
    IF NOT (k = ANY (notify_keys)) OR jsonb_typeof(notif -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Aviso no válido: %', k;
    END IF;
  END LOOP;
  perms := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(perms) WHERE value = 'true'::jsonb);
  IF perms ?| ARRAY['orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage','client_report'] THEN
    perms := perms || '{"orders_view": true}'::jsonb;
  END IF;
  IF perms ? 'prices_edit' THEN perms := perms || '{"catalog_edit": true}'::jsonb; END IF;
  IF perms ? 'catalog_edit' THEN perms := perms || '{"catalog_view": true}'::jsonb; END IF;
  notif := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(notif) WHERE value = 'true'::jsonb);
  UPDATE public.business_staff SET permissions = perms, notify = notif, schedule = p_schedule WHERE id = p_link_id;
  PERFORM public.log_business_activity(link.business_id, 'staff_access_changed', NULL,
    jsonb_build_object('staff', (SELECT name FROM public.users WHERE id = link.user_id), 'permissions', perms, 'schedule', p_schedule));
END $$;
REVOKE ALL ON FUNCTION public.business_set_staff_access(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_set_staff_access(uuid, jsonb, jsonb, jsonb) TO authenticated;
