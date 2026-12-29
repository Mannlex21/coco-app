-- Un reembolso que deja el saldo en negativo cancela los banners que ese saldo estaba pagando.
ALTER TABLE public.ad_banners DROP CONSTRAINT ad_banners_status_check;
ALTER TABLE public.ad_banners ADD CONSTRAINT ad_banners_status_check
  CHECK (status IN ('review', 'approved', 'rejected', 'expired', 'cancelled'));

-- Uno por uno mientras falte saldo: primero los que aún no salen. Regresan las semanas que no habían empezado.
CREATE FUNCTION public.ad_refund_close(p_business uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  b public.ad_banners;
  today date := public.ad_today(p_business);
  started integer;
  back numeric;
  closed boolean := false;
BEGIN
  WHILE public.ad_balance(p_business) < 0 LOOP
    SELECT * INTO b FROM public.ad_banners
    WHERE business_id = p_business
      AND (status = 'review' OR (status = 'approved' AND today <= least(starts_on + weeks * 7 - 1, offer_until)))
    ORDER BY (status = 'review') DESC, starts_on DESC, created_at DESC
    LIMIT 1 FOR UPDATE;
    EXIT WHEN NOT FOUND;
    started := CASE WHEN b.status = 'review' OR today < b.starts_on THEN 0 ELSE (today - b.starts_on) / 7 + 1 END;
    back := round(b.total * (b.weeks - started) / b.weeks, 2);
    UPDATE public.ad_banners SET status = 'cancelled', image_url = NULL, reviewed_at = now(),
      reject_reason = 'La tienda reembolsó tu compra de saldo y ya no alcanzaba para este anuncio.'
    WHERE id = b.id;
    IF back > 0 THEN
      PERFORM public.ad_move(p_business, 'banner_return', back);
    END IF;
    closed := true;
  END LOOP;
  IF closed THEN
    PERFORM public.send_push(ARRAY[(SELECT "ownerId" FROM public.businesses WHERE id = p_business)],
      'Tu anuncio se canceló', 'La tienda reembolsó tu compra de saldo.',
      jsonb_build_object('type', 'ad_review', 'businessId', p_business));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.ad_refund_close(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ad_store_event(p_business uuid, p_type text, p_transaction text, p_amount numeric DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  bought public.ad_movements;
BEGIN
  IF coalesce(p_transaction, '') = '' OR NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business) THEN
    RAISE EXCEPTION 'Compra sin negocio o sin transacción';
  END IF;
  IF p_type = 'purchase' THEN
    IF coalesce(p_amount, 0) <= 0 THEN
      RAISE EXCEPTION 'Monto no válido';
    END IF;
    RETURN CASE WHEN public.ad_move(p_business, 'purchase', p_amount, 'purchase:' || p_transaction) THEN 'ok' ELSE 'known' END;
  END IF;
  -- Se descuenta lo que se abonó, del negocio que lo recibió.
  SELECT * INTO bought FROM public.ad_movements WHERE store_ref = 'purchase:' || p_transaction;
  IF NOT FOUND THEN
    -- La tienda reintenta: el reembolso no debe perderse si llega antes que la compra.
    RETURN 'missing';
  END IF;
  IF NOT public.ad_move(bought.business_id, 'refund', -bought.amount, 'refund:' || p_transaction) THEN
    RETURN 'known';
  END IF;
  PERFORM public.ad_refund_close(bought.business_id);
  RETURN 'ok';
END $$;
