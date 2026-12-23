-- Abierto 24 horas: se guarda como apertura y cierre "00:00". within_opening_hours y service_free_slots ya leen
-- cierre <= apertura como «hasta el día siguiente / fin del día»; solo faltaba permitirlo. Cualquier otra hora repetida
-- sigue rechazada.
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
        AND ((e->>'open') <> (e->>'close') OR (e->>'open') = '00:00')
      )
    )
$$;
