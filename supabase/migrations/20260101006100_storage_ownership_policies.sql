-- Storage coco-media: cada quien escribe solo en su carpeta.
-- Las politicas anteriores dejaban a CUALQUIERA, incluso sin sesion (rol anon), subir y sobrescribir
-- archivos del bucket, y a cualquier usuario autenticado borrar los de otros (logos, fotos de
-- productos, comprobantes de reembolso). La app organiza los archivos como
-- <customers|drivers|merchants>/<id>/..., donde id es el usuario (avatar, vehiculos) o el negocio.
-- Ahora escribir/borrar exige que ese id sea el propio usuario o un negocio suyo (o ser admin).
-- Leer sigue siendo publico (bucket publico: las imagenes se sirven por URL).
DROP POLICY IF EXISTS "Acceso total a coco-media para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated write dkzuzz_0" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated write dkzuzz_1" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated write dkzuzz_2" ON storage.objects;
DROP POLICY IF EXISTS "Public read dkzuzz_0" ON storage.objects;

CREATE OR REPLACE FUNCTION public.can_write_media(p_name text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT auth.uid() IS NOT NULL
     AND split_part(p_name, '/', 1) IN ('customers', 'drivers', 'merchants')
     AND (
          split_part(p_name, '/', 2) = auth.uid()::text
       OR EXISTS (SELECT 1 FROM public.businesses b
                  WHERE b.id::text = split_part(p_name, '/', 2) AND b."ownerId" = auth.uid())
       OR public.is_admin()
     )
$$;
REVOKE ALL ON FUNCTION public.can_write_media(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_write_media(text) TO authenticated;

CREATE POLICY coco_media_read ON storage.objects FOR SELECT
  USING (bucket_id = 'coco-media');
CREATE POLICY coco_media_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'coco-media' AND public.can_write_media(name));
CREATE POLICY coco_media_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'coco-media' AND public.can_write_media(name))
  WITH CHECK (bucket_id = 'coco-media' AND public.can_write_media(name));
CREATE POLICY coco_media_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'coco-media' AND public.can_write_media(name));
