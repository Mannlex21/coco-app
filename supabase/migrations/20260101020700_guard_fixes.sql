-- Hallazgos de la auditoría del 25-Dic-2026.

-- `service_strikes_from` marca desde cuándo cuentan las faltas en citas: solo la escribe admin_reinstate_business.
-- El dueño podía adelantarla y no suspenderse nunca.
CREATE OR REPLACE FUNCTION public.businesses_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending_approval';
      NEW.plan := 'free';
      NEW."weeklyDebt" := 0;
      NEW."platformFee" := 0;
      NEW.rating := 0;
      NEW."totalOrders" := 0;
      NEW."deactivatedFrom" := NULL;
      NEW.free_shipping_sponsor := 'business';
      NEW.max_staff := 100;
      NEW.service_strikes_from := NULL;
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW."platformFee" IS DISTINCT FROM OLD."platformFee"
       OR NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt"
       OR NEW."lastPaymentDate" IS DISTINCT FROM OLD."lastPaymentDate"
       OR NEW."paymentDeadline" IS DISTINCT FROM OLD."paymentDeadline"
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW."totalOrders" IS DISTINCT FROM OLD."totalOrders"
       OR NEW."deactivatedFrom" IS DISTINCT FROM OLD."deactivatedFrom"
       OR NEW.free_shipping_sponsor IS DISTINCT FROM OLD.free_shipping_sponsor
       OR NEW.max_staff IS DISTINCT FROM OLD.max_staff
       OR NEW.service_strikes_from IS DISTINCT FROM OLD.service_strikes_from
       OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
      RAISE EXCEPTION 'No puedes modificar ese dato del negocio';
    END IF;
  END IF;

  -- Pendiente de aprobación, suspendido o desactivado: no puede estar abierto.
  IF NEW.status IS DISTINCT FROM 'active' THEN
    NEW."isOpen" := false;
  END IF;
  RETURN NEW;
END $$;

-- Lo que se enlaza en el catálogo tiene que ser del mismo negocio (como ya pasa con las secciones).
ALTER POLICY product_modifiers_write ON public.product_modifiers
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p JOIN public.modifier_groups g ON g.business_id = p.business_id
                      WHERE p.id = product_modifiers.product_id AND g.id = product_modifiers.modifier_group_id
                        AND public.has_business_permission(p.business_id, 'catalog_edit')));
ALTER POLICY modifier_group_options_write ON public.modifier_group_options
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups g JOIN public.modifier_options o ON o.business_id = g.business_id
                      WHERE g.id = modifier_group_options.group_id AND o.id = modifier_group_options.option_id
                        AND public.has_business_permission(g.business_id, 'catalog_edit')));
ALTER POLICY cross_sell_items_write ON public.product_cross_sell_items
  WITH CHECK (EXISTS (SELECT 1 FROM public.product_cross_sell_groups cg
                      JOIN public.products p ON p.id = cg.origin_product_id
                      JOIN public.products s ON s.business_id = p.business_id
                      WHERE cg.id = product_cross_sell_items.group_id
                        AND s.id = product_cross_sell_items.suggested_product_id
                        AND public.has_business_permission(p.business_id, 'catalog_edit')));

-- La reseña reportada tiene aviso propio: con «admin_report» la app admin abría Cobranza.
CREATE OR REPLACE FUNCTION public.report_review(p_review_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.visible_review_author(p_review_id);
  INSERT INTO public.review_reports (review_id, reporter_id, reason)
  VALUES (p_review_id, auth.uid(), left(btrim(p_reason), 250))
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    PERFORM public.notify_admins('admin_review', 'Reseña reportada', left(btrim(p_reason), 250));
  END IF;
END $$;
