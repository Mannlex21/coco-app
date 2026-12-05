-- RLS hardening. Antes: solo orders/products/product_sections/users tenian RLS,
-- y las politicas de escritura permitian a cualquier usuario autenticado.

-- ---------- Helpers ----------
CREATE OR REPLACE FUNCTION public.is_business_owner(bid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = bid AND b."ownerId" = auth.uid()) $$;

CREATE OR REPLACE FUNCTION public.is_driver() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'driver') $$;

-- ---------- Activar RLS ----------
ALTER TABLE public.businesses                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hours            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_groups           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_options          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_modifiers         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_cross_sell_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_cross_sell_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_addresses            ENABLE ROW LEVEL SECURITY;

-- ---------- Quitar politicas inseguras ----------
DROP POLICY IF EXISTS "Permitir actualización a usuarios autenticados" ON public.products;
DROP POLICY IF EXISTS "Permitir eliminación a usuarios autenticados"   ON public.products;
DROP POLICY IF EXISTS "Permitir inserción a usuarios autenticados"     ON public.products;
DROP POLICY IF EXISTS "Permitir eliminación a usuarios autenticados"   ON public.product_sections;
DROP POLICY IF EXISTS "Permitir inserción a usuarios autenticados"     ON public.product_sections;
DROP POLICY IF EXISTS "Los perfiles son visibles por todos" ON public.users;
DROP POLICY IF EXISTS "Los usuarios solo pueden actualizar su propio perfil" ON public.users;
DROP POLICY IF EXISTS "Repartidores pueden actualizar ordenes que toman" ON public.orders;
DROP POLICY IF EXISTS "Repartidores pueden ver las ordenes asignadas"   ON public.orders;

-- ---------- businesses ----------
CREATE POLICY businesses_select ON public.businesses FOR SELECT USING (true);
CREATE POLICY businesses_insert ON public.businesses FOR INSERT TO authenticated WITH CHECK (auth.uid() = "ownerId");
CREATE POLICY businesses_update ON public.businesses FOR UPDATE TO authenticated USING (auth.uid() = "ownerId") WITH CHECK (auth.uid() = "ownerId");
CREATE POLICY businesses_delete ON public.businesses FOR DELETE TO authenticated USING (auth.uid() = "ownerId");

-- ---------- tablas con business_id directo ----------
CREATE POLICY business_hours_select ON public.business_hours FOR SELECT USING (true);
CREATE POLICY business_hours_write  ON public.business_hours FOR ALL TO authenticated
  USING (public.is_business_owner(business_id)) WITH CHECK (public.is_business_owner(business_id));

CREATE POLICY sections_select ON public.sections FOR SELECT USING (true);
CREATE POLICY sections_write  ON public.sections FOR ALL TO authenticated
  USING (public.is_business_owner(business_id)) WITH CHECK (public.is_business_owner(business_id));

CREATE POLICY modifier_groups_select ON public.modifier_groups FOR SELECT USING (true);
CREATE POLICY modifier_groups_write  ON public.modifier_groups FOR ALL TO authenticated
  USING (public.is_business_owner(business_id)) WITH CHECK (public.is_business_owner(business_id));

CREATE POLICY products_write ON public.products FOR ALL TO authenticated
  USING (public.is_business_owner(business_id)) WITH CHECK (public.is_business_owner(business_id));

-- ---------- tablas hijas ----------
CREATE POLICY modifier_options_select ON public.modifier_options FOR SELECT USING (true);
CREATE POLICY modifier_options_write  ON public.modifier_options FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = modifier_group_id AND public.is_business_owner(g.business_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups g WHERE g.id = modifier_group_id AND public.is_business_owner(g.business_id)));

CREATE POLICY product_modifiers_select ON public.product_modifiers FOR SELECT USING (true);
CREATE POLICY product_modifiers_write  ON public.product_modifiers FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND public.is_business_owner(p.business_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND public.is_business_owner(p.business_id)));

CREATE POLICY product_sections_write ON public.product_sections FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND public.is_business_owner(p.business_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND public.is_business_owner(p.business_id)));

CREATE POLICY cross_sell_groups_select ON public.product_cross_sell_groups FOR SELECT USING (true);
CREATE POLICY cross_sell_groups_write  ON public.product_cross_sell_groups FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = origin_product_id AND public.is_business_owner(p.business_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = origin_product_id AND public.is_business_owner(p.business_id)));

CREATE POLICY cross_sell_items_select ON public.product_cross_sell_items FOR SELECT USING (true);
CREATE POLICY cross_sell_items_write  ON public.product_cross_sell_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.product_cross_sell_groups g JOIN public.products p ON p.id = g.origin_product_id
                 WHERE g.id = group_id AND public.is_business_owner(p.business_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.product_cross_sell_groups g JOIN public.products p ON p.id = g.origin_product_id
                 WHERE g.id = group_id AND public.is_business_owner(p.business_id)));

-- ---------- user_addresses ----------
CREATE POLICY user_addresses_own ON public.user_addresses FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ---------- orders (driver) ----------
-- Repartidor ve ordenes propias y las aceptadas sin asignar; solo puede tomarlas para si.
CREATE POLICY orders_driver_select ON public.orders FOR SELECT TO authenticated
  USING (driver_id = auth.uid() OR (driver_id IS NULL AND status = 'accepted' AND public.is_driver()));
CREATE POLICY orders_driver_update ON public.orders FOR UPDATE TO authenticated
  USING (public.is_driver() AND (driver_id = auth.uid() OR (driver_id IS NULL AND status = 'accepted')))
  WITH CHECK (driver_id = auth.uid());

-- ---------- order_items: visibles/insertables segun la orden ----------
CREATE POLICY order_items_select ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id));  -- hereda RLS de orders
CREATE POLICY order_items_insert ON public.order_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.client_id = auth.uid()));

-- ---------- users ----------
CREATE POLICY users_select_own ON public.users FOR SELECT TO authenticated USING (auth.uid() = id);
-- Contrapartes de una orden visible (cliente, repartidor) y repartidores propios del negocio.
CREATE POLICY users_select_related ON public.users FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.client_id = users.id OR o.driver_id = users.id)
  OR EXISTS (SELECT 1 FROM public.businesses b WHERE b."ownerId" = auth.uid() AND users.id::text = ANY (b."ownDriverIds"))
);
CREATE POLICY users_update_own ON public.users FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
