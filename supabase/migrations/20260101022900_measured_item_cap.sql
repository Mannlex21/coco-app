-- Por peso o medida la cantidad son pasos (50 g, 10 cm…): el tope general de 99 dejaba fuera 5 kg.
-- Sin máximo propio, estos productos admiten 999 pasos, como los que se cuentan por archivo.
-- Las comandas de mesa siguen en 99.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.order_items_check_product()'::regprocedure);
  out text;
BEGIN
  out := replace(src,
    'CASE WHEN prod.attachment_kind IS NULL OR prod.attachment_count = ''manual''',
    'CASE WHEN prod.sale_unit = ''piece'' AND (prod.attachment_kind IS NULL OR prod.attachment_count = ''manual'')');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar order_items_check_product'; END IF;
  EXECUTE out;
END $do$;
