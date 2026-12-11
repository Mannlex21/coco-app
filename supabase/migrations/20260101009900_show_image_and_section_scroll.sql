-- Productos: "Mostrar imagen". En false el producto no lleva imagen y el cliente no ve ni la imagen por defecto.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS show_image boolean NOT NULL DEFAULT true;
UPDATE public.products SET image_url = NULL WHERE show_image = false;

-- Secciones: dirección del scroll. 'horizontal' solo tiene sentido con visualization_type = 'grid'.
ALTER TABLE public.sections ADD COLUMN IF NOT EXISTS scroll_direction text NOT NULL DEFAULT 'vertical';
ALTER TABLE public.sections DROP CONSTRAINT IF EXISTS sections_scroll_direction_check;
ALTER TABLE public.sections ADD CONSTRAINT sections_scroll_direction_check
  CHECK (scroll_direction IN ('vertical', 'horizontal') AND (scroll_direction = 'vertical' OR visualization_type = 'grid'));

-- duplicate_product conserva la preferencia de imagen.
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
    business_id, name, description, price, image_url, show_image, is_available,
    max_per_order, tags, compare_at_price, calories
  )
  VALUES (
    src.business_id, src.name || ' (copia)', src.description, src.price, src.image_url, src.show_image,
    src.is_available, src.max_per_order, src.tags, src.compare_at_price, src.calories
  )
  RETURNING id INTO new_id;

  INSERT INTO public.product_sections (product_id, section_id)
  SELECT new_id, section_id FROM public.product_sections WHERE product_id = p_product_id;
  INSERT INTO public.product_modifiers (product_id, modifier_group_id, position)
  SELECT new_id, modifier_group_id, position FROM public.product_modifiers WHERE product_id = p_product_id;
  RETURN new_id;
END $function$;

NOTIFY pgrst, 'reload schema';
