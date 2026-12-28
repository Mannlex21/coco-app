-- Duplicar un producto conserva la marca de alcohol: sin ella la copia se vendería sin preguntar la edad.
-- Con el permiso retirado, duplicar uno marcado falla. Sirve con las apps actuales; sin productos con alcohol no cambia nada.
CREATE OR REPLACE FUNCTION public.duplicate_product_extras(p_from uuid, p_to uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  UPDATE public.products n SET
    kind = s.kind, price_type = s.price_type, duration_minutes = s.duration_minutes, allow_note = s.allow_note,
    sale_unit = s.sale_unit, unit_step = s.unit_step, price_tiers = s.price_tiers, variant_names = s.variant_names,
    extra_images = s.extra_images, lead_time_hours = s.lead_time_hours, attachment_kind = s.attachment_kind, attachment_label = s.attachment_label, attachment_required = s.attachment_required, attachment_count = s.attachment_count,
    is_alcohol = s.is_alcohol
  FROM public.products s WHERE n.id = p_to AND s.id = p_from;
  INSERT INTO public.product_variants (product_id, value1, value2, price, stock, image_url, is_available, position)
  SELECT p_to, value1, value2, price, stock, image_url, is_available, position
  FROM public.product_variants WHERE product_id = p_from;
$function$;
