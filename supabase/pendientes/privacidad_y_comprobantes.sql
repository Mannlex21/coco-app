-- NO es una migración: `supabase db push` no la toca.
-- Rompe las apps anteriores al 24-Dic-2026 (leen `users` completo y suben sobrescribiendo). Aplicar solo cuando las
-- apps nuevas estén instaladas en todos los teléfonos y en la web: moverla a supabase/migrations/ con la fecha que toque.
-- Requiere la 20100 (my_profile).

-- De otra persona (cliente, repartidor o empleado con quien compartes un pedido) solo se lee nombre, teléfono y foto.
REVOKE SELECT ON public.users FROM anon, authenticated;
GRANT SELECT (id, name, phone, avatar_url) ON public.users TO authenticated;

-- Un comprobante o evidencia ya subido no se puede sustituir.
ALTER POLICY coco_private_update ON storage.objects
  USING (bucket_id = 'coco-private' AND public.is_admin())
  WITH CHECK (bucket_id = 'coco-private' AND public.is_admin());
