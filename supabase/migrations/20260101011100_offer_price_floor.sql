-- Anunciar entrega: el negocio ofrece al repartidor independiente lo pactado con el cliente o MAS (nunca menos, para
-- no afectar al repartidor). Lo que ofrece de mas lo cubre el negocio: orders.driver_fee_extra guarda ese excedente
-- para que el patrocinio de Coco (envio gratis) siga calculandose sobre lo pactado y no se infle.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_fee_extra numeric(10,2) NOT NULL DEFAULT 0;

DROP FUNCTION IF EXISTS public.offer_order_to_independents(uuid, numeric);
CREATE FUNCTION public.offer_order_to_independents(p_order_id uuid, p_price numeric DEFAULT NULL) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  base numeric;
  total integer;
  until_at timestamptz;
BEGIN
  SELECT o.business_id, o.status, o.driver_id, o.fulfillment, o.offer_until, o.driver_fee, o.driver_fee_extra INTO ord
  FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL OR ord.fulfillment <> 'delivery' THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;
  IF ord.offer_until IS NOT NULL AND ord.offer_until > now() THEN
    RAISE EXCEPTION 'Ya se está buscando repartidor: espera a que termine el tiempo de espera';
  END IF;
  base := ord.driver_fee - ord.driver_fee_extra;
  IF p_price IS NOT NULL THEN
    IF p_price > 1000 THEN
      RAISE EXCEPTION 'El envío que ofreces no puede pasar de $1,000';
    END IF;
    IF p_price < base THEN
      RAISE EXCEPTION 'No puedes ofrecer menos de lo pactado con el cliente ($%)', to_char(base, 'FM999990.00');
    END IF;
    UPDATE public.orders SET driver_fee = round(p_price, 2), driver_fee_extra = round(p_price, 2) - base
    WHERE id = p_order_id;
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*), max(expires_at) INTO total, until_at FROM public.order_offers
  WHERE order_id = p_order_id AND expires_at > now();
  IF total = 0 THEN
    RAISE EXCEPTION '%', public.no_independent_reason(p_order_id);
  END IF;
  UPDATE public.orders SET offer_until = until_at WHERE id = p_order_id;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.offer_order_to_independents(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offer_order_to_independents(uuid, numeric) TO authenticated;

-- El credito de Coco por envio gratis se calcula sobre lo pactado, sin el excedente que puso el negocio.
CREATE OR REPLACE FUNCTION public.orders_settle_delivered()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  fee numeric;
  cap numeric;
  used numeric;
  agreed numeric := NEW.driver_fee - NEW.driver_fee_extra;
  credit numeric := 0;
BEGIN
  fee := public.business_fee(NEW.subtotal);
  NEW.platform_fee := fee;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cuota por pedido');

  -- Envio gratis de Coco: solo cuando lo llevo un independiente (con repartidor propio no hay que reembolsar).
  IF NEW.fulfillment = 'delivery' AND NEW.free_shipping AND NEW.shipping_sponsor = 'coco'
     AND NEW.driver_type = 'independent' AND agreed > 0 THEN
    cap := public.platform_setting('coco_sponsor_weekly_cap');
    SELECT coalesce(-sum(amount), 0) INTO used
    FROM public.business_ledger
    WHERE business_id = NEW.business_id AND kind = 'free_shipping_credit'
      AND created_at >= date_trunc('week', now() AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City')) AT TIME ZONE coalesce((SELECT b.timezone FROM public.businesses b WHERE b.id = NEW.business_id), 'America/Mexico_City');
    credit := CASE WHEN cap = 0 THEN agreed ELSE least(agreed, greatest(cap - used, 0)) END;
    IF credit > 0 THEN
      NEW.shipping_credit := credit;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'free_shipping_credit', -credit, 'Envío gratis patrocinado por Coco');
    END IF;
  END IF;
  RETURN NEW;
END $function$;
