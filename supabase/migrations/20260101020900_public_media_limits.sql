-- El almacén de fotos públicas se creó a mano en producción: en una base nueva no existía. En producción no cambia nada.
-- Los límites deben coincidir con IMAGE_RULES en shared/infrastructure/supabase/imageRules.ts.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('coco-media', 'coco-media', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
