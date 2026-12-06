-- Giros de negocio mas especificos para el registro: comida, compras y servicios con cita.
-- La categoria solo orienta (etiqueta y modos de atencion sugeridos); las reglas las dan
-- fulfillment_modes y service_places.

ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_category_check;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_category_check CHECK (
    category IN ('food', 'cafe', 'bakery', 'grocery', 'pharmacy', 'retail', 'hardware', 'pets', 'florist', 'beauty', 'health', 'repairs', 'auto', 'professional', 'education', 'services', 'other'));

NOTIFY pgrst, 'reload schema';
