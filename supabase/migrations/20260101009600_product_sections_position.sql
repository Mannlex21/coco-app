-- Orden de los productos DENTRO de cada seccion.
-- Hasta ahora el cliente ordenaba los productos de una seccion por products.position (orden global),
-- asi que no se podia mover un producto en "Cena" sin moverlo tambien en las demas secciones donde aparece.
-- product_sections.position guarda el orden por seccion (1..n). Los productos nuevos de una seccion
-- quedan al final.
--
-- Cambio aditivo: el codigo anterior no lee la columna y sigue funcionando.
-- Reversa: DROP TRIGGER product_sections_set_position ON public.product_sections;
--          DROP FUNCTION public.product_sections_set_position();
--          DROP INDEX public.product_sections_section_position_idx;
--          ALTER TABLE public.product_sections DROP COLUMN position;

ALTER TABLE public.product_sections
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;

-- Orden inicial: el que ya veia el cliente (position global del producto), sin empates.
UPDATE public.product_sections ps
SET position = r.rn
FROM (
  SELECT ps2.section_id, ps2.product_id,
         row_number() OVER (
           PARTITION BY ps2.section_id
           ORDER BY p.position, p.created_at, p.id
         ) AS rn
  FROM public.product_sections ps2
  JOIN public.products p ON p.id = ps2.product_id
) r
WHERE ps.section_id = r.section_id
  AND ps.product_id = r.product_id;

-- Una fila nueva sin posicion (0) se agrega al final de su seccion.
CREATE OR REPLACE FUNCTION public.product_sections_set_position() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.position = 0 THEN
    SELECT coalesce(max(position), 0) + 1 INTO NEW.position
    FROM public.product_sections
    WHERE section_id = NEW.section_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS product_sections_set_position ON public.product_sections;
CREATE TRIGGER product_sections_set_position
  BEFORE INSERT ON public.product_sections
  FOR EACH ROW EXECUTE FUNCTION public.product_sections_set_position();

CREATE INDEX IF NOT EXISTS product_sections_section_position_idx
  ON public.product_sections (section_id, position);

NOTIFY pgrst, 'reload schema';
