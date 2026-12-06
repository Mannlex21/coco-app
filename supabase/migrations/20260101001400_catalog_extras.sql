-- Catalogo: agotado por hoy, horario por seccion, limite por pedido, etiquetas, precio anterior,
-- calorias, nota del cliente por articulo y duplicar producto / grupo de modificadores.

-- ---------- Productos ----------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sold_out_until timestamptz,
  ADD COLUMN IF NOT EXISTS max_per_order integer,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS compare_at_price numeric,
  ADD COLUMN IF NOT EXISTS calories integer;

ALTER TABLE public.products
  ADD CONSTRAINT products_max_per_order_check CHECK (max_per_order IS NULL OR max_per_order > 0),
  ADD CONSTRAINT products_calories_check CHECK (calories IS NULL OR calories >= 0),
  ADD CONSTRAINT products_compare_at_price_check CHECK (compare_at_price IS NULL OR compare_at_price > price),
  ADD CONSTRAINT products_tags_check CHECK (tags <@ ARRAY[
    'vegetarian', 'vegan', 'spicy', 'gluten_free', 'contains_nuts', 'contains_dairy', 'popular', 'new'
  ]::text[]);

-- Agotado "por hoy": hasta la medianoche del negocio (su zona horaria). Pasada esa hora el
-- producto vuelve solo; is_available sigue siendo la pausa manual.
CREATE OR REPLACE FUNCTION public.set_product_sold_out(p_product_id uuid, p_sold_out boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
  tz text;
BEGIN
  SELECT p.business_id, b.timezone INTO biz, tz
  FROM public.products p JOIN public.businesses b ON b.id = p.business_id
  WHERE p.id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.is_business_owner(biz) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;
  UPDATE public.products
  SET sold_out_until = CASE WHEN p_sold_out
        THEN (date_trunc('day', now() AT TIME ZONE tz) + interval '1 day') AT TIME ZONE tz
        ELSE NULL END
  WHERE id = p_product_id;
END $$;
REVOKE ALL ON FUNCTION public.set_product_sold_out(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_product_sold_out(uuid, boolean) TO authenticated;

-- ---------- Horario por seccion ----------
-- Mismo formato que el horario de un repartidor: {"days":[0..6],"start":"HH:MM","end":"HH:MM"}.
-- NULL = siempre visible. Se evalua con is_on_shift y la zona horaria del negocio.
CREATE OR REPLACE FUNCTION public.valid_schedule(p jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT p IS NULL OR (
    jsonb_typeof(p->'days') = 'array'
    AND jsonb_array_length(p->'days') > 0
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(p->'days') d WHERE d !~ '^[0-6]$'
    )
    AND (p->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND (p->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND (p->>'start') <> (p->>'end')
  )
$$;

ALTER TABLE public.sections ADD COLUMN IF NOT EXISTS schedule jsonb;
ALTER TABLE public.sections
  ADD CONSTRAINT sections_schedule_check CHECK (public.valid_schedule(schedule));

-- ---------- Nota del cliente por articulo ----------
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_note_check CHECK (note IS NULL OR char_length(note) <= 200);

-- ---------- Duplicar ----------
CREATE OR REPLACE FUNCTION public.duplicate_product(p_product_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  src public.products;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.is_business_owner(src.business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;

  INSERT INTO public.products (
    business_id, name, description, price, image_url, is_available, position,
    max_per_order, tags, compare_at_price, calories
  )
  SELECT src.business_id, src.name || ' (copia)', src.description, src.price, src.image_url,
         src.is_available, coalesce(max(p.position), 0) + 1,
         src.max_per_order, src.tags, src.compare_at_price, src.calories
  FROM public.products p WHERE p.business_id = src.business_id
  RETURNING id INTO new_id;

  INSERT INTO public.product_sections (product_id, section_id)
  SELECT new_id, section_id FROM public.product_sections WHERE product_id = p_product_id;
  INSERT INTO public.product_modifiers (product_id, modifier_group_id)
  SELECT new_id, modifier_group_id FROM public.product_modifiers WHERE product_id = p_product_id;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.duplicate_modifier_group(p_group_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  src public.modifier_groups;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.modifier_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grupo no encontrado';
  END IF;
  IF NOT public.is_business_owner(src.business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;

  INSERT INTO public.modifier_groups (business_id, name, internal_name, min_selectable, max_selectable, is_available)
  VALUES (src.business_id, src.name || ' (copia)', src.internal_name, src.min_selectable, src.max_selectable, src.is_available)
  RETURNING id INTO new_id;

  INSERT INTO public.modifier_options (modifier_group_id, name, extra_price, is_available)
  SELECT new_id, name, extra_price, is_available FROM public.modifier_options WHERE modifier_group_id = p_group_id;
  RETURN new_id;
END $$;

REVOKE ALL ON FUNCTION public.duplicate_product(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duplicate_modifier_group(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_product(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_modifier_group(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
