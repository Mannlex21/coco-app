-- Adjuntos por renglón del pedido: cada producto dice qué pide (texto libre) y si es obligatorio.
-- Las apps instaladas siguen igual: un solo archivo en orders.attachment_path (.../file.ext), que vale por
-- todos los renglones. Las apps nuevas suben .../item.ext por renglón y ahí cada obligatorio trae el suyo.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS attachment_label text,
  ADD COLUMN IF NOT EXISTS attachment_required boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT products_attachment_label_check CHECK (attachment_label IS NULL OR char_length(attachment_label) <= 60);

UPDATE public.products SET attachment_kind = 'file', attachment_label = 'Receta médica' WHERE attachment_kind = 'prescription';

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS attachment_label text,
  ADD COLUMN IF NOT EXISTS attachment_paths text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT order_items_attachment_paths_check CHECK (cardinality(attachment_paths) <= 10);
CREATE INDEX IF NOT EXISTS order_items_attachment_paths_idx ON public.order_items USING gin (attachment_paths);

-- La regla anterior (un archivo por pedido) sale de order_items_check_product y queda en su propio trigger.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.order_items_check_product()'::regprocedure);
  out text;
BEGIN
  out := regexp_replace(src, 'IF prod\.attachment_kind IS NOT NULL.*?END IF;', '');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar order_items_check_product'; END IF;
  EXECUTE out;
END $do$;

CREATE OR REPLACE FUNCTION public.order_items_attachments() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  ord record;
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
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_items_attachments() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS order_items_attachments ON public.order_items;
CREATE TRIGGER order_items_attachments BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_attachments();

-- El equipo del negocio también ve los archivos de los renglones de sus pedidos.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.can_read_private_media(text)'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'RETURN split_part(p_name, ''/'', 2) = auth.uid()::text',
    'RETURN split_part(p_name, ''/'', 2) = auth.uid()::text
        OR EXISTS (SELECT 1 FROM public.order_items i JOIN public.orders o ON o.id = i.order_id
                   WHERE i.attachment_paths @> ARRAY[p_name] AND public.is_business_member(o.business_id))');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar can_read_private_media'; END IF;
  EXECUTE out;
END $do$;

-- El borrado a los 7 días también mira los renglones (la función purge-attachments hace el trabajo).
DO $do$
DECLARE
  src text := pg_get_functiondef('public.purge_order_attachments()'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'WHERE attachment_path IS NOT NULL',
    'WHERE (attachment_path IS NOT NULL
                 OR EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id = orders.id AND i.attachment_paths <> ''{}''))');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar purge_order_attachments'; END IF;
  EXECUTE out;
END $do$;

DO $do$
DECLARE
  src text := pg_get_functiondef('public.duplicate_product_extras(uuid, uuid)'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'attachment_kind = s.attachment_kind',
    'attachment_kind = s.attachment_kind, attachment_label = s.attachment_label, attachment_required = s.attachment_required');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar duplicate_product_extras'; END IF;
  EXECUTE out;
END $do$;
