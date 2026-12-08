-- 1. Visibilidad de negocios.
-- Antes cualquiera podia leer todos los negocios, incluso los pendientes de aprobacion, suspendidos o
-- desactivados. Ahora solo se leen los activos, mas los propios, los de un pedido en el que se
-- participo (cliente o repartidor), los de un repartidor vinculado, y todo para el admin.
-- La funcion es SECURITY DEFINER porque las politicas de orders ya consultan businesses (sin ella
-- habria recursion entre politicas).
CREATE OR REPLACE FUNCTION public.can_read_business(p_business uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.business_id = p_business AND (o.client_id = auth.uid() OR o.driver_id = auth.uid()))
      OR EXISTS (SELECT 1 FROM public.business_drivers bd
                 WHERE bd.business_id = p_business AND bd.driver_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.can_read_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_business(uuid) TO authenticated;

DROP POLICY IF EXISTS businesses_select ON public.businesses;
CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (
    status = 'active'
    OR auth.uid() = "ownerId"
    OR public.is_admin()
    OR public.can_read_business(id)
  );

-- 2. Negocios con catalogo: el cliente oculta los que no tienen nada que vender.
CREATE OR REPLACE FUNCTION public.business_ids_with_catalog() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT DISTINCT p.business_id FROM public.products p WHERE p.is_available
$$;
REVOKE ALL ON FUNCTION public.business_ids_with_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_ids_with_catalog() TO authenticated;

-- 3. Extras obligatorios y limites por grupo, validados en la base (antes solo en la app).
-- Se redefine order_items_price (cuerpo vigente de 20260101005100) y se agrega la validacion.
CREATE OR REPLACE FUNCTION public.order_items_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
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
    JOIN public.modifier_groups g ON g.id = o.modifier_group_id
    JOIN public.product_modifiers pm ON pm.modifier_group_id = o.modifier_group_id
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
                  WHERE o.modifier_group_id = grp.id AND o.name = x->>'name');
    IF picked < grp.min_sel THEN
      RAISE EXCEPTION 'Elige al menos % opción(es) en "%"', grp.min_sel, grp.name;
    END IF;
    IF grp.max_sel > 0 AND picked > grp.max_sel THEN
      RAISE EXCEPTION 'Elige máximo % opción(es) en "%"', grp.max_sel, grp.name;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_items_price() FROM PUBLIC, anon, authenticated;

-- 4. Mensaje con acento.
CREATE OR REPLACE FUNCTION public.orders_require_items() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.kind = 'business'
     AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = NEW.id) THEN
    RAISE EXCEPTION 'El pedido no tiene artículos';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_require_items() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
