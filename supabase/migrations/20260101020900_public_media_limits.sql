-- El límite de las fotos públicas estaba puesto a mano en producción (no cambia nada allí): en una base nueva faltaba.
-- Debe coincidir con IMAGE_RULES en shared/infrastructure/supabase/imageRules.ts.
UPDATE storage.buckets SET file_size_limit = 2097152, allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'coco-media';
