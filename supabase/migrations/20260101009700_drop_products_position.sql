-- Elimina products.position: el orden público vive en product_sections.position (migración 9600).
-- La lista de productos del negocio se ordena por created_at.
-- Rollback (los valores previos no se recuperan):
--   ALTER TABLE public.products ADD COLUMN position integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.duplicate_product(p_product_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  src public.products;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.has_business_permission(src.business_id, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;

  INSERT INTO public.products (
    business_id, name, description, price, image_url, is_available,
    max_per_order, tags, compare_at_price, calories
  )
  VALUES (
    src.business_id, src.name || ' (copia)', src.description, src.price, src.image_url,
    src.is_available, src.max_per_order, src.tags, src.compare_at_price, src.calories
  )
  RETURNING id INTO new_id;

  INSERT INTO public.product_sections (product_id, section_id)
  SELECT new_id, section_id FROM public.product_sections WHERE product_id = p_product_id;
  INSERT INTO public.product_modifiers (product_id, modifier_group_id)
  SELECT new_id, modifier_group_id FROM public.product_modifiers WHERE product_id = p_product_id;
  RETURN new_id;
END $function$;

ALTER TABLE public.products DROP COLUMN position;

NOTIFY pgrst, 'reload schema';
