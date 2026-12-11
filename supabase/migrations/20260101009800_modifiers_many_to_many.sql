-- Modificadores reutilizables: un modificador (modifier_options) pertenece al negocio y puede estar en
-- varios grupos; cada vinculo guarda su posicion. Los grupos dentro de un producto tambien se ordenan.
--
-- Antes: modifier_options.modifier_group_id (un solo grupo).
-- Ahora: modifier_options.business_id + tabla modifier_group_options (group_id, option_id, position)
--        y product_modifiers.position.
-- Reversa (se pierde el orden y las opciones compartidas quedan en un solo grupo):
--   ALTER TABLE public.modifier_options ADD COLUMN modifier_group_id uuid REFERENCES public.modifier_groups(id) ON DELETE CASCADE;
--   UPDATE public.modifier_options o SET modifier_group_id = (SELECT group_id FROM public.modifier_group_options WHERE option_id = o.id LIMIT 1);
--   (y restaurar las funciones/politicas de la migracion anterior)

-- 1. Dueno del modificador.
ALTER TABLE public.modifier_options
  ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE;
UPDATE public.modifier_options o
SET business_id = g.business_id
FROM public.modifier_groups g
WHERE g.id = o.modifier_group_id AND o.business_id IS NULL;
DELETE FROM public.modifier_options WHERE business_id IS NULL;
ALTER TABLE public.modifier_options ALTER COLUMN business_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS modifier_options_business_idx ON public.modifier_options (business_id);

-- 2. Vinculo grupo <-> modificador con posicion.
CREATE TABLE IF NOT EXISTS public.modifier_group_options (
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.modifier_options(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, option_id)
);
CREATE INDEX IF NOT EXISTS modifier_group_options_option_idx ON public.modifier_group_options (option_id);

INSERT INTO public.modifier_group_options (group_id, option_id, position)
SELECT o.modifier_group_id, o.id,
       row_number() OVER (PARTITION BY o.modifier_group_id ORDER BY o.name, o.id)
FROM public.modifier_options o
WHERE o.modifier_group_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.modifier_group_options_set_position() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.position = 0 THEN
    SELECT coalesce(max(position), 0) + 1 INTO NEW.position
    FROM public.modifier_group_options WHERE group_id = NEW.group_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS modifier_group_options_set_position ON public.modifier_group_options;
CREATE TRIGGER modifier_group_options_set_position
  BEFORE INSERT ON public.modifier_group_options
  FOR EACH ROW EXECUTE FUNCTION public.modifier_group_options_set_position();

ALTER TABLE public.modifier_group_options ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS modifier_group_options_select ON public.modifier_group_options;
CREATE POLICY modifier_group_options_select ON public.modifier_group_options FOR SELECT USING (true);
DROP POLICY IF EXISTS modifier_group_options_write ON public.modifier_group_options;
CREATE POLICY modifier_group_options_write ON public.modifier_group_options FOR ALL
  USING (EXISTS (SELECT 1 FROM public.modifier_groups g
                 WHERE g.id = modifier_group_options.group_id
                   AND public.has_business_permission(g.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups g
                      WHERE g.id = modifier_group_options.group_id
                        AND public.has_business_permission(g.business_id, 'catalog_edit')));

-- 3. Orden de los grupos dentro de un producto.
ALTER TABLE public.product_modifiers
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
UPDATE public.product_modifiers pm
SET position = r.rn
FROM (
  SELECT product_id, modifier_group_id,
         row_number() OVER (PARTITION BY product_id ORDER BY modifier_group_id) AS rn
  FROM public.product_modifiers
) r
WHERE pm.product_id = r.product_id AND pm.modifier_group_id = r.modifier_group_id;

CREATE OR REPLACE FUNCTION public.product_modifiers_set_position() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.position = 0 THEN
    SELECT coalesce(max(position), 0) + 1 INTO NEW.position
    FROM public.product_modifiers WHERE product_id = NEW.product_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS product_modifiers_set_position ON public.product_modifiers;
CREATE TRIGGER product_modifiers_set_position
  BEFORE INSERT ON public.product_modifiers
  FOR EACH ROW EXECUTE FUNCTION public.product_modifiers_set_position();

-- 4. Politicas y funciones que usaban modifier_group_id.
DROP POLICY IF EXISTS modifier_options_write ON public.modifier_options;
CREATE POLICY modifier_options_write ON public.modifier_options FOR ALL
  USING (public.has_business_permission(business_id, 'catalog_edit'))
  WITH CHECK (public.has_business_permission(business_id, 'catalog_edit'));

CREATE OR REPLACE FUNCTION public.modifier_options_guard_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.extra_price IS DISTINCT FROM OLD.extra_price AND auth.uid() IS NOT NULL THEN
    IF NOT public.has_business_permission(NEW.business_id, 'prices_edit') THEN
      RAISE EXCEPTION 'No tienes permiso para cambiar precios';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.duplicate_modifier_group(p_group_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  src public.modifier_groups;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.modifier_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grupo no encontrado';
  END IF;
  IF NOT public.has_business_permission(src.business_id, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;

  INSERT INTO public.modifier_groups (business_id, name, internal_name, min_selectable, max_selectable, is_available)
  VALUES (src.business_id, src.name || ' (copia)', src.internal_name, src.min_selectable, src.max_selectable, src.is_available)
  RETURNING id INTO new_id;

  -- Los modificadores se comparten: la copia apunta a los mismos, con el mismo orden.
  INSERT INTO public.modifier_group_options (group_id, option_id, position)
  SELECT new_id, option_id, position FROM public.modifier_group_options WHERE group_id = p_group_id;
  RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.order_items_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  prod record;
  opt record;
  grp record;
  m jsonb;
  mods jsonb := '[]'::jsonb;
  picked integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT status, business_id, kind, fulfillment INTO ord FROM public.orders WHERE id = NEW.order_id;
  -- Las citas las crea book_service con los precios del catalogo.
  IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
    RETURN NEW;
  END IF;
  IF ord.status <> 'pending' THEN
    RAISE EXCEPTION 'El pedido ya no admite cambios';
  END IF;
  IF NEW.quantity < 1 THEN
    RAISE EXCEPTION 'La cantidad debe ser al menos 1';
  END IF;

  SELECT business_id, price INTO prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR prod.business_id <> ord.business_id THEN
    RAISE EXCEPTION 'El producto no pertenece a este negocio';
  END IF;
  NEW.price_at_order := prod.price;

  IF jsonb_typeof(NEW.selected_modifiers) <> 'array' THEN
    RAISE EXCEPTION 'Extras no válidos';
  END IF;
  FOR m IN SELECT value FROM jsonb_array_elements(NEW.selected_modifiers) LOOP
    SELECT o.name, o.extra_price INTO opt
    FROM public.modifier_options o
    JOIN public.modifier_group_options go ON go.option_id = o.id
    JOIN public.modifier_groups g ON g.id = go.group_id
    JOIN public.product_modifiers pm ON pm.modifier_group_id = g.id
    WHERE pm.product_id = NEW.product_id AND o.name = m->>'name' AND o.is_available AND g.is_available
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La opción "%" ya no está disponible', m->>'name';
    END IF;
    mods := mods || jsonb_build_array(jsonb_build_object('name', opt.name, 'price', opt.extra_price));
  END LOOP;
  NEW.selected_modifiers := mods;

  -- Minimo y maximo de opciones por grupo.
  FOR grp IN
    SELECT g.id, g.name, coalesce(g.min_selectable, 0) AS min_sel, coalesce(g.max_selectable, 1) AS max_sel
    FROM public.product_modifiers pm
    JOIN public.modifier_groups g ON g.id = pm.modifier_group_id
    WHERE pm.product_id = NEW.product_id AND g.is_available
  LOOP
    SELECT count(*) INTO picked
    FROM jsonb_array_elements(mods) x
    WHERE EXISTS (SELECT 1 FROM public.modifier_options o
                  JOIN public.modifier_group_options go ON go.option_id = o.id
                  WHERE go.group_id = grp.id AND o.name = x->>'name');
    IF picked < grp.min_sel THEN
      RAISE EXCEPTION 'Elige al menos % opción(es) en "%"', grp.min_sel, grp.name;
    END IF;
    IF grp.max_sel > 0 AND picked > grp.max_sel THEN
      RAISE EXCEPTION 'Elige máximo % opción(es) en "%"', grp.max_sel, grp.name;
    END IF;
  END LOOP;
  RETURN NEW;
END $function$;

-- duplicate_product copia tambien el orden de los grupos.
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
  INSERT INTO public.product_modifiers (product_id, modifier_group_id, position)
  SELECT new_id, modifier_group_id, position FROM public.product_modifiers WHERE product_id = p_product_id;
  RETURN new_id;
END $function$;

-- 5. Fuera la columna vieja.
ALTER TABLE public.modifier_options DROP COLUMN modifier_group_id;

NOTIFY pgrst, 'reload schema';
