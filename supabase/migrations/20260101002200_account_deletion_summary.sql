-- Resumen de lo que pasaria al eliminar la cuenta propia (para la pantalla de confirmacion).
CREATE OR REPLACE FUNCTION public.account_deletion_summary() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT jsonb_build_object(
    'businessesDeleted', (
      SELECT count(*) FROM public.businesses b
      WHERE b."ownerId" = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id)),
    'businessesKept', (
      SELECT count(*) FROM public.businesses b
      WHERE b."ownerId" = auth.uid() AND EXISTS (SELECT 1 FROM public.orders o WHERE o.business_id = b.id)),
    'ordersInProgress', (
      SELECT count(*) FROM public.orders o
      WHERE o.status IN ('pending', 'accepted', 'assigned', 'in_transit')
        AND (o.client_id = auth.uid() OR o.driver_id = auth.uid()
             OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = auth.uid()))),
    'ordersKept', (
      SELECT count(*) FROM public.orders o
      WHERE o.client_id = auth.uid() OR o.driver_id = auth.uid()
         OR o.business_id IN (SELECT id FROM public.businesses WHERE "ownerId" = auth.uid())),
    'debt', (
      SELECT coalesce(sum("weeklyDebt"), 0) FROM public.businesses WHERE "ownerId" = auth.uid())
  )
$$;
REVOKE ALL ON FUNCTION public.account_deletion_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_deletion_summary() TO authenticated;
NOTIFY pgrst, 'reload schema';
