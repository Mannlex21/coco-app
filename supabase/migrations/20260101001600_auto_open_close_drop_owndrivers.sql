-- 1) Abrir y cerrar el negocio solo, segun businesses."openingHours" y businesses.timezone.
-- 2) Se elimina businesses."ownDriverIds": los repartidores propios viven en business_drivers
--    (la migracion 0700 ya paso los existentes a vinculos activos y nada mas usa la columna).

ALTER TABLE public.businesses DROP COLUMN IF EXISTS "ownDriverIds";

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS "autoSchedule" boolean NOT NULL DEFAULT false;

-- ¿Esta el negocio dentro de su horario en el instante p_at? Mismo criterio que is_on_shift:
-- si close < open el turno cruza la medianoche (cuenta el dia en que empezo).
CREATE OR REPLACE FUNCTION public.within_opening_hours(p_hours jsonb, p_timezone text, p_at timestamptz DEFAULT now())
  RETURNS boolean
  LANGUAGE sql STABLE SET search_path = ''
  AS $$
  WITH n AS (SELECT p_at AT TIME ZONE p_timezone AS t)
  SELECT EXISTS (
    SELECT 1
    FROM n, jsonb_array_elements(p_hours) e
    WHERE NOT (e->>'isClosed')::boolean
      AND CASE WHEN (e->>'open')::time < (e->>'close')::time
        THEN (e->>'day')::int = extract(dow FROM n.t)::int
             AND n.t::time >= (e->>'open')::time AND n.t::time < (e->>'close')::time
        ELSE ((e->>'day')::int = extract(dow FROM n.t)::int AND n.t::time >= (e->>'open')::time)
             OR ((e->>'day')::int = (extract(dow FROM n.t)::int + 6) % 7 AND n.t::time < (e->>'close')::time)
      END
  )
$$;

-- Al activar el modo automatico, o al cambiar horario/zona, el estado se alinea al instante.
CREATE OR REPLACE FUNCTION public.businesses_sync_open() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW."autoSchedule" THEN
    NEW."isOpen" := public.within_opening_hours(NEW."openingHours", NEW.timezone);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS businesses_sync_open ON public.businesses;
CREATE TRIGGER businesses_sync_open
  BEFORE UPDATE OF "autoSchedule", "openingHours", timezone ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_sync_open();

-- Cada minuto: solo se cambia el estado en el momento en que el horario cambia (abre o cierra).
-- Asi, abrir o cerrar a mano se respeta hasta el siguiente cambio del horario.
CREATE OR REPLACE FUNCTION public.apply_opening_schedule() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.businesses b
  SET "isOpen" = public.within_opening_hours(b."openingHours", b.timezone)
  WHERE b."autoSchedule"
    AND public.within_opening_hours(b."openingHours", b.timezone)
        <> public.within_opening_hours(b."openingHours", b.timezone, now() - interval '1 minute')
$$;
REVOKE ALL ON FUNCTION public.apply_opening_schedule() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('apply-opening-schedule', '* * * * *', $$SELECT public.apply_opening_schedule()$$);

NOTIFY pgrst, 'reload schema';
