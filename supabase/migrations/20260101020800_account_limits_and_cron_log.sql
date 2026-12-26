-- Auditoría del 25-Dic-2026. Sirve con las apps ya publicadas.

-- ---------- Borrar la cuenta: tampoco con dinero de otra persona pendiente ----------
-- Efectivo de pedidos entregados que el negocio no ha confirmado. «Ya lo entregué» no basta: se marca con un toque.
CREATE OR REPLACE FUNCTION public.account_cash_to_hand(p_user uuid) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT coalesce(sum(o.total - o.driver_fee), 0) FROM public.orders o
  WHERE o.driver_id = p_user AND o.driver_type = 'independent' AND o.kind = 'business' AND o.payment_method = 'cash'
    AND o.status = 'delivered' AND o.total > o.driver_fee AND o.cash_confirmed_at IS NULL
    -- Si el dueño ya borró su cuenta no queda quien confirme: no se atrapa al repartidor.
    AND NOT EXISTS (
      SELECT 1 FROM public.businesses b JOIN auth.users u ON u.id = b."ownerId"
      WHERE b.id = o.business_id AND u.email = 'eliminado-' || u.id || '@eliminado.invalid')
$$;

-- Apartados que los negocios de la cuenta deben devolver.
CREATE OR REPLACE FUNCTION public.account_refunds_pending(p_user uuid) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT count(*)::integer FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
  WHERE b."ownerId" = p_user AND o.deposit_refund = 'pending'
$$;

REVOKE ALL ON FUNCTION public.account_cash_to_hand(uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.account_refunds_pending(uuid) FROM public, anon, authenticated;

DO $do$
DECLARE
  src text := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'PERFORM set_config(''coco.business_admin'', ''on'', true);',
    'IF public.account_cash_to_hand(uid) > 0 THEN
    RAISE EXCEPTION ''Tienes efectivo de pedidos que el negocio no ha confirmado. Entrégalo y pide que lo confirme'';
  END IF;
  IF public.account_refunds_pending(uid) > 0 THEN
    RAISE EXCEPTION ''Tienes apartados por devolver a tus clientes. Devuélvelos antes de eliminar tu cuenta'';
  END IF;

  PERFORM set_config(''coco.business_admin'', ''on'', true);');
  IF out = src THEN RAISE EXCEPTION 'No se pudo ajustar delete_my_account'; END IF;
  EXECUTE out;
END $do$;

-- El aviso previo también cuenta el adeudo del repartidor: antes se borraban sus tarjetas y luego fallaba el borrado.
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
      + greatest(public.billing_balance(NULL, auth.uid()), 0),
    'cashToHand', public.account_cash_to_hand(auth.uid()),
    'refundsPending', public.account_refunds_pending(auth.uid())
  )
$$;

-- ---------- El «máximo por pedido» del negocio cuenta todos los renglones del producto ----------
DO $do$
DECLARE
  src text := pg_get_functiondef('public.order_items_check_product()'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'IF NEW.quantity > cap THEN',
    'IF NEW.quantity + coalesce((SELECT sum(i.quantity) FROM public.order_items i WHERE prod.max_per_order IS NOT NULL
       AND i.order_id = NEW.order_id AND i.product_id = NEW.product_id), 0) > cap THEN');
  IF out = src THEN RAISE EXCEPTION 'No se pudo ajustar order_items_check_product'; END IF;
  EXECUTE out;
END $do$;

-- ---------- La bitácora de tareas automáticas solo guarda una semana ----------
-- Sin esto crece unos 2 MB al día.
SELECT cron.schedule('purge-cron-history', '33 4 * * *',
  $$DELETE FROM cron.job_run_details WHERE start_time < now() - interval '7 days'$$);
