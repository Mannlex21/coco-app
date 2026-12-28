-- Las apps anteriores al 24-Dic-2026 (incluida la web publicada ese día) leen `users` completo y suben sobrescribiendo:
-- dejan de funcionar hasta actualizarse. Para deshacer: GRANT SELECT ON public.users TO authenticated.

-- De otra persona (cliente, repartidor o empleado con quien compartes un pedido) solo se lee nombre, teléfono y foto.
REVOKE SELECT ON public.users FROM anon, authenticated;
GRANT SELECT (id, name, phone, avatar_url) ON public.users TO authenticated;

-- Un comprobante o evidencia ya subido no se puede sustituir.
ALTER POLICY coco_private_update ON storage.objects
  USING (bucket_id = 'coco-private' AND public.is_admin())
  WITH CHECK (bucket_id = 'coco-private' AND public.is_admin());
