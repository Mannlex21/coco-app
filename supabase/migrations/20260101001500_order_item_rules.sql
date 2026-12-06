-- Reglas del catalogo al pedir: no se vende un producto pausado o agotado por hoy, y la
-- cantidad respeta max_per_order. Se valida en la base, sea cual sea la app que cree el pedido.
CREATE OR REPLACE FUNCTION public.order_items_check_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
BEGIN
  SELECT * INTO prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF NOT prod.is_available OR (prod.sold_out_until IS NOT NULL AND prod.sold_out_until > now()) THEN
    RAISE EXCEPTION '% no está disponible', prod.name;
  END IF;
  IF prod.max_per_order IS NOT NULL AND NEW.quantity > prod.max_per_order THEN
    RAISE EXCEPTION '% permite máximo % por pedido', prod.name, prod.max_per_order;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS order_items_check_product ON public.order_items;
CREATE TRIGGER order_items_check_product
  BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_check_product();
