-- L-18 (QA ronda 2): el intervalo entre citas solo puede ser uno de los que ofrece la app
-- (15, 30, 45, 60, 90 o 120 min). Antes la base aceptaba cualquier valor entre 15 y 480
-- (por ejemplo 20), que la app no sabe mostrar ni editar con sus opciones.
--
-- Datos actuales: todos los negocios usan 30 o 60, así que la restricción nueva se cumple.
-- Reversible: volver a `CHECK (service_slot_minutes BETWEEN 15 AND 480)`.

ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_service_slot_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_service_slot_check CHECK (service_slot_minutes IN (15, 30, 45, 60, 90, 120));
