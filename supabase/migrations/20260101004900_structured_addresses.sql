-- Direcciones por campos (país, estado, municipio, colonia, calle, números, CP, referencias).
-- Se guardan desglosadas en `address_parts` (jsonb) y la columna `address` sigue siendo el texto de una
-- línea que ya usan pedidos, repartidores y negocios: nada de lo existente cambia ni se rompe.
-- Las filas anteriores quedan con address_parts NULL (solo texto) hasta que se editen.

ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS address_parts jsonb;
ALTER TABLE public.businesses     ADD COLUMN IF NOT EXISTS address_parts jsonb;

-- Debe ser un objeto y de tamaño razonable (evita que se use la columna para guardar basura).
ALTER TABLE public.user_addresses DROP CONSTRAINT IF EXISTS user_addresses_address_parts_check;
ALTER TABLE public.user_addresses ADD CONSTRAINT user_addresses_address_parts_check
  CHECK (address_parts IS NULL OR (jsonb_typeof(address_parts) = 'object' AND pg_column_size(address_parts) <= 2000));

ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_address_parts_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_address_parts_check
  CHECK (address_parts IS NULL OR (jsonb_typeof(address_parts) = 'object' AND pg_column_size(address_parts) <= 2000));

NOTIFY pgrst, 'reload schema';
