-- Horario de atencion del negocio: 7 elementos {day (0 = domingo), open, close, isClosed}.
-- close menor que open cruza la medianoche. La zona horaria vive en businesses.timezone y se
-- configura junto al horario. Por ahora es informativo: abrir/cerrar sigue siendo manual (isOpen).
CREATE OR REPLACE FUNCTION public.valid_opening_hours(p jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT jsonb_typeof(p) = 'array'
    AND jsonb_array_length(p) = 7
    AND (SELECT count(DISTINCT e->>'day') FROM jsonb_array_elements(p) e) = 7
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p) e
      WHERE NOT (
        (e->>'day') ~ '^[0-6]$'
        AND (e->>'open') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND (e->>'close') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND jsonb_typeof(e->'isClosed') = 'boolean'
        AND (e->>'open') <> (e->>'close')
      )
    )
$$;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS "openingHours" jsonb NOT NULL DEFAULT '[
    {"day":0,"open":"09:00","close":"22:00","isClosed":false},
    {"day":1,"open":"09:00","close":"22:00","isClosed":false},
    {"day":2,"open":"09:00","close":"22:00","isClosed":false},
    {"day":3,"open":"09:00","close":"22:00","isClosed":false},
    {"day":4,"open":"09:00","close":"22:00","isClosed":false},
    {"day":5,"open":"09:00","close":"22:00","isClosed":false},
    {"day":6,"open":"09:00","close":"22:00","isClosed":false}
  ]'::jsonb;

ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_opening_hours_check CHECK (public.valid_opening_hours("openingHours"));

NOTIFY pgrst, 'reload schema';
