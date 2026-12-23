-- Auditoría de seguridad (22-Dic-2026).
-- 1. El cliente solo inserta renglones en sus pedidos de negocio pendientes. En mandados y citas las
--    validaciones de precio y negocio no corren, y se podían alterar existencias ajenas.
--    Los renglones de citas los crea book_service (SECURITY DEFINER), que no pasa por esta política.
DROP POLICY order_items_insert ON public.order_items;
CREATE POLICY order_items_insert ON public.order_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id AND o.client_id = auth.uid()
      AND o.kind = 'business' AND o.fulfillment <> 'service' AND o.status = 'pending'
  ));

-- Una cantidad negativa inflaba las existencias.
ALTER TABLE public.order_items ADD CONSTRAINT order_items_quantity_positive CHECK (quantity > 0);

-- 2. Al crear un pedido se limpian las columnas internas que el cliente podía fijar.
CREATE OR REPLACE FUNCTION public.orders_force_initial_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz_status text;
BEGIN
  -- Sin sesion (cron, funciones internas, SQL del admin) no se toca nada.
  IF auth.uid() IS NULL OR NEW.kind <> 'business' THEN
    RETURN NEW;
  END IF;

  SELECT status INTO biz_status FROM public.businesses WHERE id = NEW.business_id;
  IF biz_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'El negocio no está disponible';
  END IF;

  NEW.status := 'pending';
  NEW.payment_status := 'pending';
  NEW.driver_id := NULL;
  NEW.driver_type := NULL;
  NEW.vehicle_id := NULL;
  NEW.accepted_at := NULL;
  NEW.delivered_at := NULL;
  NEW.cancelled_by := NULL;
  NEW.cancellation_reason := NULL;
  NEW.advance_collected_at := NULL;
  NEW.platform_fee := 0;
  NEW.shipping_credit := 0;
  -- Columnas que solo escribe el sistema después de crear el pedido.
  NEW.driver_fee_extra := 0;
  NEW.needs_review := false;
  NEW.offer_until := NULL;
  NEW.no_driver_at := NULL;
  NEW.in_transit_at := NULL;
  NEW.report_available_at := NULL;
  NEW.assigned_at := NULL;
  NEW.started_at := NULL;
  NEW.auto_closed_at := NULL;
  NEW.client_says_received_at := NULL;
  NEW.cancel_requested_at := NULL;
  NEW.deposit_refund := NULL;
  NEW.deposit_refund_due_at := NULL;
  NEW.deposit_refunded_at := NULL;
  NEW.deposit_reported_at := NULL;
  NEW.deposit_proof_url := NULL;
  NEW.refund_evidence_url := NULL;
  NEW.cash_handed_at := NULL;
  NEW.cash_confirmed_at := NULL;
  NEW.cash_report_open_at := NULL;
  NEW.proposed_for := NULL;
  NEW.proposal_note := NULL;
  NEW.proposal_expires_at := NULL;
  NEW.delivered_location := NULL;
  NEW.route_snapshot := NULL;
  IF NEW.fulfillment <> 'delivery' THEN
    NEW.driver_fee := 0;
    NEW.free_shipping := false;
    NEW.shipping_sponsor := NULL;
  END IF;
  -- Las citas fijan su vencimiento en orders_check_business; el resto lo fija orders_set_expiry.
  IF NEW.fulfillment <> 'service' THEN
    NEW.expires_at := NULL;
  END IF;
  RETURN NEW;
END $function$;
