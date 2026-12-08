-- Inventario opcional por producto y tope de unidades por pedido.
--  * products.stock: unidades disponibles; null = el negocio no controla inventario (como antes).
--    Los servicios (citas) no llevan inventario.
--  * Al crearse un articulo se descuenta del inventario (la fila del producto se bloquea, asi dos pedidos
--    a la vez no venden la ultima pieza dos veces). Un pedido cancelado, vencido o borrado devuelve las piezas.
--  * Sin un maximo propio, un articulo admite hasta platform_setting('order_max_quantity_per_item') unidades.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock integer;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_stock_check;
ALTER TABLE public.products ADD CONSTRAINT products_stock_check CHECK (stock IS NULL OR stock >= 0);

CREATE OR REPLACE FUNCTION public.order_items_check_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  cap integer;
BEGIN
  SELECT * INTO prod FROM public.products WHERE id = NEW.product_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF NOT prod.is_available OR (prod.sold_out_until IS NOT NULL AND prod.sold_out_until > now()) THEN
    RAISE EXCEPTION '% no está disponible', prod.name;
  END IF;
  cap := coalesce(prod.max_per_order, public.platform_setting('order_max_quantity_per_item')::integer);
  IF NEW.quantity > cap THEN
    RAISE EXCEPTION '% permite máximo % por pedido', prod.name, cap;
  END IF;
  IF prod.kind = 'product' AND prod.stock IS NOT NULL THEN
    IF prod.stock < NEW.quantity THEN
      IF prod.stock = 0 THEN
        RAISE EXCEPTION '% está agotado', prod.name;
      END IF;
      RAISE EXCEPTION '% solo tiene % disponibles', prod.name, prod.stock;
    END IF;
    UPDATE public.products SET stock = stock - NEW.quantity WHERE id = prod.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_items_check_product() FROM PUBLIC, anon, authenticated;

-- Devuelve al inventario las piezas de un pedido que ya no se entregara.
CREATE OR REPLACE FUNCTION public.restore_order_stock(p_order_id uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.products p SET stock = p.stock + i.qty
  FROM (SELECT product_id, sum(quantity)::integer AS qty FROM public.order_items
        WHERE order_id = p_order_id GROUP BY product_id) i
  WHERE p.id = i.product_id AND p.stock IS NOT NULL AND p.kind = 'product'
$$;
REVOKE ALL ON FUNCTION public.restore_order_stock(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.orders_restore_stock() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.restore_order_stock(CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END);
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.orders_restore_stock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_restore_stock_cancel ON public.orders;
CREATE TRIGGER orders_restore_stock_cancel AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public.orders_restore_stock();

-- Un pedido pendiente que se borra (por ejemplo, el que se limpia cuando falla al agregar sus articulos).
DROP TRIGGER IF EXISTS orders_restore_stock_delete ON public.orders;
CREATE TRIGGER orders_restore_stock_delete BEFORE DELETE ON public.orders
  FOR EACH ROW WHEN (OLD.status NOT IN ('cancelled', 'delivered'))
  EXECUTE FUNCTION public.orders_restore_stock();

NOTIFY pgrst, 'reload schema';
