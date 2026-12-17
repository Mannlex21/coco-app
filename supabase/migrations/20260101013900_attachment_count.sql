-- Cómo se cuenta la cantidad de un producto con archivos: la elige el cliente ('manual'), por archivo ('file')
-- o por página ('page'). En los dos últimos la cantidad es la suma de páginas × copias de sus archivos.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS attachment_count text NOT NULL DEFAULT 'manual',
  ADD CONSTRAINT products_attachment_count_check CHECK (attachment_count IN ('manual', 'file', 'page'));

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS attachment_units jsonb NOT NULL DEFAULT '[]'::jsonb,
  DROP CONSTRAINT order_items_attachment_paths_check,
  ADD CONSTRAINT order_items_attachment_paths_check CHECK (cardinality(attachment_paths) <= 30);

-- Contando por página se pasa fácil del tope general (99): sin máximo propio, estos productos admiten 999.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.order_items_check_product()'::regprocedure);
  out text;
BEGIN
  out := replace(src,
    'coalesce(prod.max_per_order, public.platform_setting(''order_max_quantity_per_item'')::integer)',
    'coalesce(prod.max_per_order, CASE WHEN prod.attachment_kind IS NULL OR prod.attachment_count = ''manual''
    THEN public.platform_setting(''order_max_quantity_per_item'')::integer ELSE 999 END)');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar order_items_check_product'; END IF;
  EXECUTE out;
END $do$;

CREATE OR REPLACE FUNCTION public.order_items_attachments() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  ord record;
  total numeric;
BEGIN
  SELECT * INTO prod FROM public.products WHERE id = NEW.product_id;
  -- Lo que se pidió queda en el renglón aunque el negocio cambie el producto después.
  NEW.attachment_label := CASE WHEN prod.attachment_kind IS NOT NULL THEN
    coalesce(nullif(btrim(prod.attachment_label), ''),
             CASE prod.attachment_kind WHEN 'prescription' THEN 'Receta médica' ELSE 'Archivo' END) END;
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.attachment_paths) AS p(path)
             WHERE p.path IS NULL OR char_length(p.path) > 300
                OR p.path NOT LIKE 'customers/' || auth.uid()::text || '/attachments/%') THEN
    RAISE EXCEPTION 'Archivo adjunto no válido';
  END IF;
  IF NEW.attachment_label IS NOT NULL AND prod.attachment_required AND cardinality(NEW.attachment_paths) = 0 THEN
    SELECT attachment_path INTO ord FROM public.orders WHERE id = NEW.order_id;
    IF FOUND AND (ord.attachment_path IS NULL OR ord.attachment_path LIKE '%/item.%') THEN
      RAISE EXCEPTION '% necesita que adjuntes: %', prod.name, NEW.attachment_label;
    END IF;
  END IF;

  IF NEW.attachment_label IS NULL OR prod.attachment_count = 'manual' OR cardinality(NEW.attachment_paths) = 0 THEN
    NEW.attachment_units := '[]'::jsonb;
    RETURN NEW;
  END IF;
  -- El número de páginas lo declara la app (la base no abre el archivo), pero la cantidad debe cuadrar con él.
  IF jsonb_typeof(NEW.attachment_units) <> 'array' OR jsonb_array_length(NEW.attachment_units) <> cardinality(NEW.attachment_paths)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.attachment_units) AS u(unit)
                WHERE coalesce(u.unit->>'pages', '') !~ '^[1-9][0-9]{0,2}$' OR coalesce(u.unit->>'copies', '') !~ '^[1-9][0-9]{0,2}$'
                   OR (prod.attachment_count = 'file' AND u.unit->>'pages' <> '1')) THEN
    RAISE EXCEPTION 'Vuelve a elegir los archivos de % (actualiza la app si no ves las copias)', prod.name;
  END IF;
  SELECT sum((u.unit->>'pages')::numeric * (u.unit->>'copies')::numeric) INTO total
    FROM jsonb_array_elements(NEW.attachment_units) AS u(unit);
  IF total <> NEW.quantity THEN
    RAISE EXCEPTION 'La cantidad de % no coincide con sus archivos', prod.name;
  END IF;
  RETURN NEW;
END $$;

DO $do$
DECLARE
  src text := pg_get_functiondef('public.duplicate_product_extras(uuid, uuid)'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'attachment_required = s.attachment_required',
    'attachment_required = s.attachment_required, attachment_count = s.attachment_count');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar duplicate_product_extras'; END IF;
  EXECUTE out;
END $do$;
