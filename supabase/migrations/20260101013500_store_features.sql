-- Tienda por tipo de negocio: productos y servicios juntos, venta por unidad y mayoreo, variantes,
-- varias fotos, foto en modificadores, encargos programados (con anticipo) y archivos/receta.
-- Todo aditivo: las apps instaladas siguen funcionando (solo no muestran lo nuevo).

-- ---------- Giros nuevos ----------
INSERT INTO public.business_categories (id, label, group_id, position, default_fulfillment_modes, default_service_places) VALUES
  ('fast_food', 'Comida rápida', 'food_drink', 40, '{delivery,pickup}', '{at_business}'),
  ('icecream', 'Helados y aguas', 'food_drink', 50, '{delivery,pickup}', '{at_business}'),
  ('snacks', 'Snacks y botanas', 'food_drink', 60, '{delivery,pickup}', '{at_business}'),
  ('tortilla', 'Tortillería', 'food_drink', 70, '{delivery,pickup}', '{at_business}'),
  ('clothing', 'Ropa y calzado', 'shops', 70, '{delivery,pickup}', '{at_business}'),
  ('stationery', 'Papelería', 'shops', 80, '{delivery,pickup}', '{at_business}'),
  ('gifts', 'Regalos', 'shops', 90, '{delivery,pickup}', '{at_business}'),
  ('jewelry', 'Joyería y bisutería', 'shops', 100, '{delivery,pickup}', '{at_business}'),
  ('fabrics', 'Telas y mercería', 'shops', 110, '{delivery,pickup}', '{at_business}'),
  ('paint', 'Pinturas', 'shops', 120, '{delivery,pickup}', '{at_business}'),
  ('furniture', 'Mueblería', 'shops', 130, '{delivery,pickup}', '{at_business}'),
  ('appliances', 'Electrodomésticos', 'shops', 140, '{delivery,pickup}', '{at_business}'),
  ('home_improvement', 'Mejoras del hogar', 'shops', 150, '{delivery,pickup}', '{at_business}')
ON CONFLICT (id) DO NOTHING;

-- ---------- Columnas ----------
CREATE OR REPLACE FUNCTION public.valid_price_tiers(p jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN jsonb_typeof(p) <> 'array' THEN false
    WHEN jsonb_array_length(p) > 5 THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p) t
      WHERE CASE
        WHEN jsonb_typeof(t->'min') IS DISTINCT FROM 'number' OR jsonb_typeof(t->'price') IS DISTINCT FROM 'number' THEN true
        ELSE (t->>'min')::numeric < 2 OR (t->>'min')::numeric <> trunc((t->>'min')::numeric) OR (t->>'price')::numeric < 0
      END)
  END
$$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sale_unit text NOT NULL DEFAULT 'piece',
  ADD COLUMN IF NOT EXISTS unit_step numeric(6,3) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS price_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS variant_names text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS extra_images text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lead_time_hours integer,
  ADD COLUMN IF NOT EXISTS attachment_kind text,
  ADD CONSTRAINT products_sale_unit_check CHECK (sale_unit IN ('piece', 'kg', 'm', 'l')),
  ADD CONSTRAINT products_unit_step_check CHECK (unit_step > 0 AND unit_step <= 100),
  ADD CONSTRAINT products_price_tiers_check CHECK (public.valid_price_tiers(price_tiers)),
  ADD CONSTRAINT products_variant_names_check CHECK (cardinality(variant_names) <= 2),
  ADD CONSTRAINT products_extra_images_check CHECK (cardinality(extra_images) <= 4),
  ADD CONSTRAINT products_lead_time_check CHECK (lead_time_hours BETWEEN 1 AND 720),
  ADD CONSTRAINT products_attachment_kind_check CHECK (attachment_kind IN ('file', 'prescription'));

ALTER TABLE public.modifier_options
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD CONSTRAINT modifier_options_image_len_check CHECK (image_url IS NULL OR char_length(image_url) <= 500);

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS preorder_deposit_percent integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT businesses_preorder_deposit_check CHECK (preorder_deposit_percent BETWEEN 0 AND 50);

-- ---------- Variantes ----------
CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  value1 text NOT NULL CHECK (char_length(value1) BETWEEN 1 AND 30),
  value2 text CHECK (char_length(value2) BETWEEN 1 AND 30),
  price numeric CHECK (price >= 0),
  stock integer CHECK (stock >= 0),
  image_url text CHECK (char_length(image_url) <= 500),
  is_available boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS product_variants_values_key
  ON public.product_variants (product_id, value1, coalesce(value2, ''));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_variants TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_variants TO authenticated;
CREATE POLICY product_variants_select ON public.product_variants FOR SELECT USING (true);
CREATE POLICY product_variants_write ON public.product_variants FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id
                 AND public.has_business_permission(p.business_id, 'catalog_edit')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id
                      AND public.has_business_permission(p.business_id, 'catalog_edit')));

-- Cambiar precios (mayoreo y variantes) pide el mismo permiso que el precio del producto.
CREATE OR REPLACE FUNCTION public.products_guard_tiers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.price_tiers IS DISTINCT FROM OLD.price_tiers AND auth.uid() IS NOT NULL
     AND NOT public.has_business_permission(NEW.business_id, 'prices_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar precios';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER products_guard_tiers BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_guard_tiers();

CREATE OR REPLACE FUNCTION public.product_variants_guard_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.price IS DISTINCT FROM OLD.price AND auth.uid() IS NOT NULL
     AND NOT public.has_business_permission(
       (SELECT business_id FROM public.products WHERE id = NEW.product_id), 'prices_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar precios';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER product_variants_guard_price BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.product_variants_guard_price();

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD CONSTRAINT orders_attachment_len_check CHECK (attachment_path IS NULL OR char_length(attachment_path) <= 300);

-- El anticipo ya no es solo de las citas: tambien de los pedidos programados (encargos).
ALTER TABLE public.orders DROP CONSTRAINT orders_deposit_service_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_deposit_service_check
  CHECK (fulfillment = 'service' OR scheduled_for IS NOT NULL OR (deposit_amount = 0 AND deposit_paid_at IS NULL));
ALTER TABLE public.orders DROP CONSTRAINT orders_service_only_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_service_only_check
  CHECK (fulfillment = 'service'
         OR (duration_minutes IS NULL AND NOT total_is_estimate AND (scheduled_for IS NOT NULL OR deposit_due_at IS NULL)));

-- Un pedido normal ahora puede llevar fecha (encargo); las citas siguen exigiendo fecha y lugar.
ALTER TABLE public.orders DROP CONSTRAINT orders_service_fields_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_service_fields_check
  CHECK ((fulfillment = 'service' AND scheduled_for IS NOT NULL AND service_place IS NOT NULL)
         OR (fulfillment <> 'service' AND service_place IS NULL));

-- ---------- Articulos del pedido ----------
CREATE OR REPLACE FUNCTION public.order_items_check_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  var public.product_variants;
  ord record;
  cap integer;
  has_variants boolean;
  v_stock integer;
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

  IF auth.uid() IS NOT NULL THEN
    SELECT fulfillment, scheduled_for, attachment_path INTO ord FROM public.orders WHERE id = NEW.order_id;
    IF FOUND THEN
      IF (prod.kind = 'service') <> (ord.fulfillment = 'service') THEN
        RAISE EXCEPTION '%', CASE WHEN prod.kind = 'service'
          THEN prod.name || ' es un servicio: agéndalo como cita'
          ELSE prod.name || ' es un producto: pídelo como pedido' END;
      END IF;
      IF prod.lead_time_hours IS NOT NULL AND ord.fulfillment <> 'service'
         AND (ord.scheduled_for IS NULL OR ord.scheduled_for < now() + make_interval(hours => prod.lead_time_hours, mins => -5)) THEN
        RAISE EXCEPTION '% se encarga con % horas de anticipación: elige fecha y hora', prod.name, prod.lead_time_hours;
      END IF;
      IF prod.attachment_kind IS NOT NULL AND ord.attachment_path IS NULL THEN
        RAISE EXCEPTION '%', CASE prod.attachment_kind
          WHEN 'prescription' THEN prod.name || ' necesita la foto de la receta'
          ELSE prod.name || ' necesita que adjuntes tu archivo' END;
      END IF;
    END IF;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.product_variants WHERE product_id = prod.id) INTO has_variants;
  IF has_variants THEN
    IF NEW.variant_id IS NULL THEN
      RAISE EXCEPTION 'Elige una opción de % (actualiza la app si no la ves)', prod.name;
    END IF;
    SELECT * INTO var FROM public.product_variants WHERE id = NEW.variant_id AND product_id = prod.id FOR UPDATE;
    IF NOT FOUND OR NOT var.is_available THEN
      RAISE EXCEPTION 'La opción elegida de % ya no está disponible', prod.name;
    END IF;
    v_stock := var.stock;
  ELSE
    NEW.variant_id := NULL;
    v_stock := prod.stock;
  END IF;

  IF prod.kind = 'product' AND v_stock IS NOT NULL THEN
    IF v_stock < NEW.quantity THEN
      IF v_stock = 0 THEN
        RAISE EXCEPTION '% está agotado', prod.name;
      END IF;
      RAISE EXCEPTION '% solo tiene % disponibles', prod.name, v_stock;
    END IF;
    IF has_variants THEN
      UPDATE public.product_variants SET stock = stock - NEW.quantity WHERE id = var.id;
    ELSE
      UPDATE public.products SET stock = stock - NEW.quantity WHERE id = prod.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.restore_order_stock(p_order_id uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.products p SET stock = p.stock + i.qty
  FROM (SELECT product_id, sum(quantity)::integer AS qty FROM public.order_items
        WHERE order_id = p_order_id AND variant_id IS NULL GROUP BY product_id) i
  WHERE p.id = i.product_id AND p.stock IS NOT NULL AND p.kind = 'product';
  UPDATE public.product_variants v SET stock = v.stock + i.qty
  FROM (SELECT variant_id, sum(quantity)::integer AS qty FROM public.order_items
        WHERE order_id = p_order_id AND variant_id IS NOT NULL GROUP BY variant_id) i
  WHERE v.id = i.variant_id AND v.stock IS NOT NULL;
$$;

-- El nombre guardado en el pedido dice que se pidio ("Playera · M · Rojo", "Jamón (250 g)"):
-- asi lo leen igual negocio, repartidor y apps viejas.
CREATE OR REPLACE FUNCTION public.order_items_fill_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod record;
  v_variant text;
  v_unit text := '';
BEGIN
  SELECT p.name, p.sale_unit, p.unit_step INTO prod FROM public.products p WHERE p.id = NEW.product_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  SELECT concat_ws(' · ', v.value1, v.value2) INTO v_variant
  FROM public.product_variants v WHERE v.id = NEW.variant_id AND v.product_id = NEW.product_id;
  IF prod.sale_unit <> 'piece' THEN
    v_unit := ' (' || CASE
      WHEN prod.unit_step < 1 THEN trim_scale(prod.unit_step * CASE prod.sale_unit WHEN 'm' THEN 100 ELSE 1000 END)::text
        || ' ' || CASE prod.sale_unit WHEN 'kg' THEN 'g' WHEN 'm' THEN 'cm' ELSE 'ml' END
      ELSE trim_scale(prod.unit_step)::text || ' ' || prod.sale_unit
    END || ')';
  END IF;
  NEW.product_name := prod.name || coalesce(' · ' || v_variant, '') || v_unit;
  RETURN NEW;
END $$;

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
  v_price numeric;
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

  SELECT business_id, price, price_tiers INTO prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR prod.business_id <> ord.business_id THEN
    RAISE EXCEPTION 'El producto no pertenece a este negocio';
  END IF;

  -- Precio propio de la variante; si no tiene, el del producto con su escalon de mayoreo.
  SELECT v.price INTO v_price FROM public.product_variants v
  WHERE v.id = NEW.variant_id AND v.product_id = NEW.product_id;
  IF v_price IS NULL THEN
    SELECT least(prod.price, (t->>'price')::numeric) INTO v_price
    FROM jsonb_array_elements(prod.price_tiers) t
    WHERE (t->>'min')::numeric <= NEW.quantity
    ORDER BY (t->>'min')::numeric DESC LIMIT 1;
    v_price := coalesce(v_price, prod.price);
  END IF;
  NEW.price_at_order := v_price;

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

-- Igual que antes, mas el anticipo de los encargos (sobre el subtotal ya recalculado).
CREATE OR REPLACE FUNCTION public.order_items_resync_total() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v_order uuid;
  ord record;
  p record;
  biz record;
  sub numeric;
  dep numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  FOR v_order IN SELECT DISTINCT order_id FROM new_rows LOOP
    SELECT business_id, kind, fulfillment, delivery_location, delivery_municipality_key, scheduled_for INTO ord
    FROM public.orders WHERE id = v_order;
    IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
      CONTINUE;
    END IF;
    SELECT coalesce(sum(i.quantity * (i.price_at_order
             + (SELECT coalesce(sum((x->>'price')::numeric), 0) FROM jsonb_array_elements(i.selected_modifiers) x))), 0)
      INTO sub
    FROM public.order_items i WHERE i.order_id = v_order;

    SELECT "minOrder" AS min_order, preorder_deposit_percent AS pct, deposit_hold_minutes AS hold
      INTO biz FROM public.businesses WHERE id = ord.business_id;
    IF sub < coalesce(biz.min_order, 0) THEN
      RAISE EXCEPTION 'El pedido mínimo es $%', to_char(biz.min_order, 'FM999990.00');
    END IF;
    dep := CASE WHEN ord.scheduled_for IS NOT NULL THEN round(sub * biz.pct / 100.0, 2) ELSE 0 END;

    SELECT * INTO p FROM public.delivery_pricing(ord.business_id, ord.fulfillment, sub, ord.delivery_location,
                                                 ord.delivery_municipality_key);
    PERFORM set_config('coco.order_items_action', 'on', true);
    UPDATE public.orders
    SET subtotal = sub,
        delivery_cost = p.delivery_cost,
        driver_fee = p.driver_fee,
        free_shipping = p.free_shipping,
        shipping_sponsor = p.sponsor,
        total = sub + p.delivery_cost,
        deposit_amount = dep,
        deposit_due_at = CASE WHEN dep > 0 THEN least(now() + make_interval(mins => biz.hold), ord.scheduled_for) END
    WHERE id = v_order;
    PERFORM set_config('coco.order_items_action', 'off', true);
  END LOOP;
  RETURN NULL;
END $$;


-- ---------- Pedidos ----------
-- Alta: valida el pedido programado y el archivo adjunto. El minimo de compra no aplica a las citas.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.orders_check_business()'::regprocedure);
  out text;
BEGIN
  out := replace(src,
    'IF NEW.subtotal < biz."minOrder" THEN',
    'IF NEW.fulfillment <> ''service'' AND NEW.subtotal < biz."minOrder" THEN');
  out := replace(out,
    'IF NEW.fulfillment = ''service'' THEN
    IF biz.deposit_required AND',
    'IF NEW.attachment_path IS NOT NULL AND (auth.uid() IS NOT NULL)
     AND NEW.attachment_path NOT LIKE ''customers/'' || auth.uid()::text || ''/attachments/%'' THEN
    RAISE EXCEPTION ''Archivo adjunto no válido'';
  END IF;
  IF NEW.fulfillment <> ''service'' AND NEW.scheduled_for IS NOT NULL THEN
    IF NEW.scheduled_for <= now() OR NEW.scheduled_for > now() + interval ''60 days'' THEN
      RAISE EXCEPTION ''Elige una fecha futura (máximo 60 días)'';
    END IF;
    IF jsonb_array_length(biz.hours) > 0 AND NOT public.within_opening_hours(biz.hours, biz.timezone, NEW.scheduled_for) THEN
      RAISE EXCEPTION ''El negocio no atiende a esa hora'';
    END IF;
  END IF;

  IF NEW.fulfillment = ''service'' THEN
    IF biz.deposit_required AND');
  IF out = src OR position('Archivo adjunto no válido' IN out) = 0 THEN
    RAISE EXCEPTION 'No se pudo actualizar orders_check_business';
  END IF;
  EXECUTE out;

  -- Un pedido programado se puede pedir y aceptar con el negocio cerrado.
  src := pg_get_functiondef('public.orders_require_open_business()'::regprocedure);
  out := replace(src, 'NEW.fulfillment IN (''delivery'', ''pickup'')',
                 'NEW.fulfillment IN (''delivery'', ''pickup'') AND NEW.scheduled_for IS NULL');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar orders_require_open_business'; END IF;
  EXECUTE out;

  -- Cerrar el negocio cancela los pedidos inmediatos pendientes, no los encargos.
  src := pg_get_functiondef('public.businesses_close_cancels_pending()'::regprocedure);
  out := replace(src, 'AND o.status = ''pending'' AND o.fulfillment', 'AND o.status = ''pending'' AND o.scheduled_for IS NULL AND o.fulfillment');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar businesses_close_cancels_pending'; END IF;
  EXECUTE out;

  src := pg_get_functiondef('public.orders_guard_update()'::regprocedure);
  out := replace(src, 'IF OLD.fulfillment <> ''service''
         AND NOT coalesce(', 'IF OLD.fulfillment <> ''service'' AND OLD.scheduled_for IS NULL
         AND NOT coalesce(');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar orders_guard_update (apertura)'; END IF;
  src := out;
  out := replace(src, 'OR NEW.deposit_reported_at IS DISTINCT FROM OLD.deposit_reported_at',
                 'OR NEW.deposit_reported_at IS DISTINCT FROM OLD.deposit_reported_at
     OR NEW.attachment_path IS DISTINCT FROM OLD.attachment_path');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar orders_guard_update (adjunto)'; END IF;
  EXECUTE out;

  -- La comision de apartado es solo de las citas; el anticipo de un encargo solo se devuelve.
  src := pg_get_functiondef('public.orders_service_commission()'::regprocedure);
  out := replace(src, 'IF fee > 0 THEN', 'IF fee > 0 AND NEW.fulfillment = ''service'' THEN');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar orders_service_commission'; END IF;
  EXECUTE out;

  -- Un encargo cuenta las horas desde su fecha, no desde que se acepto.
  src := pg_get_functiondef('public.close_stale_orders()'::regprocedure);
  out := replace(src, 'o.accepted_at < now()', 'greatest(o.accepted_at, o.scheduled_for) < now()');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar close_stale_orders'; END IF;
  EXECUTE out;

  src := pg_get_functiondef('public.expire_unpaid_deposits()'::regprocedure);
  out := replace(src, 'fulfillment = ''service'' AND status IN', '(fulfillment = ''service'' OR scheduled_for IS NOT NULL) AND status IN');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar expire_unpaid_deposits'; END IF;
  EXECUTE out;

  src := pg_get_functiondef('public.orders_push_notify()'::regprocedure);
  out := replace(src, 'NEW.cancelled_by = ''system'' AND NEW.fulfillment = ''service'' AND NEW.deposit_amount > 0',
                 'NEW.cancelled_by = ''system'' AND NEW.deposit_amount > 0 AND NEW.cancellation_reason = ''No se recibió el apartado a tiempo''');
  out := replace(out, '''Cita liberada'',', 'CASE WHEN NEW.fulfillment = ''service'' THEN ''Cita liberada'' ELSE ''Encargo cancelado'' END,');
  out := replace(out, '''No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.''',
                 'CASE WHEN NEW.fulfillment = ''service'' THEN ''No recibimos tu apartado a tiempo y el horario se liberó. Puedes volver a agendar.'' ELSE ''No recibimos tu anticipo a tiempo y el encargo se canceló. Puedes volver a pedirlo.'' END');
  out := replace(out, '''Cita liberada por falta de apartado'',', 'CASE WHEN NEW.fulfillment = ''service'' THEN ''Cita liberada por falta de apartado'' ELSE ''Encargo sin anticipo'' END,');
  out := replace(out, ''' no pagó su apartado y el horario quedó libre''', ''' no pagó a tiempo y se canceló''');
  out := replace(out, 'THEN ''Te esperan el ''', 'THEN CASE WHEN NEW.fulfillment = ''service'' THEN ''Te esperan el '' ELSE ''Programado para el '' END');
  IF out = src OR position('Programado para el' IN out) = 0 THEN RAISE EXCEPTION 'No se pudo actualizar orders_push_notify'; END IF;
  EXECUTE out;

  -- El cliente reporta una devolucion pendiente tambien de un encargo.
  src := pg_get_functiondef('public.client_report_service(uuid,text)'::regprocedure);
  out := replace(src, 'IF ord.fulfillment <> ''service'' OR ord.status', 'IF ord.status');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar client_report_service'; END IF;
  EXECUTE out;

  src := pg_get_functiondef('public.client_report_deposit(uuid,text)'::regprocedure);
  out := replace(src, 'IF ord.fulfillment <> ''service'' OR ord.deposit_amount', 'IF ord.deposit_amount');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar client_report_deposit'; END IF;
  EXECUTE out;

  -- Al confirmar el anticipo de un encargo, el total pasa a ser lo que falta cobrar al entregar:
  -- asi repartidor y negocio (tambien con apps viejas) cobran la cantidad correcta.
  src := pg_get_functiondef('public.business_set_deposit_paid(uuid,boolean)'::regprocedure);
  out := replace(src, 'IF ord.fulfillment <> ''service'' OR ord.deposit_amount', 'IF ord.deposit_amount');
  out := replace(out, 'SET deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END,',
                 'SET total = CASE WHEN fulfillment = ''service'' THEN total
                     ELSE subtotal + delivery_cost - CASE WHEN p_paid THEN deposit_amount ELSE 0 END END,
      deposit_paid_at = CASE WHEN p_paid THEN now() ELSE NULL END,');
  IF out = src OR position('SET total = CASE' IN out) = 0 THEN
    RAISE EXCEPTION 'No se pudo actualizar business_set_deposit_paid';
  END IF;
  EXECUTE out;
END $do$;

-- El reembolso del anticipo tambien corre para encargos (no solo citas).
DROP TRIGGER orders_service_commission ON public.orders;
CREATE TRIGGER orders_service_commission BEFORE UPDATE OF status ON public.orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND (NEW.fulfillment = 'service' OR NEW.deposit_amount > 0))
  EXECUTE FUNCTION public.orders_service_commission();

-- El negocio tiene hasta 12 horas (o hasta la fecha) para confirmar un encargo.
CREATE OR REPLACE FUNCTION public.orders_set_expiry() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.status = 'pending' AND NEW.expires_at IS NULL THEN
    NEW.expires_at := CASE WHEN NEW.scheduled_for IS NULL THEN now() + public.order_accept_timeout()
                           ELSE least(now() + interval '12 hours', NEW.scheduled_for) END;
  END IF;
  RETURN NEW;
END $$;

-- ---------- Archivos adjuntos ----------
UPDATE storage.buckets SET allowed_mime_types = allowed_mime_types || '{application/pdf}'::text[]
WHERE id = 'coco-private' AND NOT ('application/pdf' = ANY (allowed_mime_types));

CREATE OR REPLACE FUNCTION public.private_media_kind(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'deposits' THEN 'deposit'
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'attachments' THEN 'attachment'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'refunds' THEN 'refund'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'reports' THEN 'report'
  END
  WHERE split_part(p_name, '/', 4) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(p_name, '/', 5) <> ''
$$;

-- El adjunto (receta, archivo a imprimir) solo lo ven su cliente y el equipo del negocio del pedido.
DO $do$
DECLARE
  src text := pg_get_functiondef('public.can_read_private_media(text)'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'SELECT client_id, business_id INTO ord',
    'IF k = ''attachment'' THEN
    RETURN split_part(p_name, ''/'', 2) = auth.uid()::text
        OR EXISTS (SELECT 1 FROM public.orders o
                   WHERE o.attachment_path = p_name AND public.is_business_member(o.business_id));
  END IF;
  SELECT client_id, business_id INTO ord');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar can_read_private_media'; END IF;
  EXECUTE out;
END $do$;

-- Borra los adjuntos 7 dias despues de cerrado el pedido (la funcion usa la API de Storage).
CREATE OR REPLACE FUNCTION public.purge_order_attachments() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE attachment_path IS NOT NULL
                 AND status IN ('delivered', 'cancelled')
                 AND updated_at < now() - interval '7 days') THEN
    RETURN;
  END IF;
  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';
  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Sin configuracion para purgar adjuntos';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := replace(fn_url, 'send-push', 'purge-attachments'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := '{}'::jsonb
  );
END $$;
REVOKE ALL ON FUNCTION public.purge_order_attachments() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('purge-order-attachments', '41 4 * * *', 'SELECT public.purge_order_attachments()');

-- ---------- Duplicar producto: copia tambien lo nuevo ----------
CREATE OR REPLACE FUNCTION public.duplicate_product_extras(p_from uuid, p_to uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.products n SET
    kind = s.kind, price_type = s.price_type, duration_minutes = s.duration_minutes, allow_note = s.allow_note,
    sale_unit = s.sale_unit, unit_step = s.unit_step, price_tiers = s.price_tiers, variant_names = s.variant_names,
    extra_images = s.extra_images, lead_time_hours = s.lead_time_hours, attachment_kind = s.attachment_kind
  FROM public.products s WHERE n.id = p_to AND s.id = p_from;
  INSERT INTO public.product_variants (product_id, value1, value2, price, stock, image_url, is_available, position)
  SELECT p_to, value1, value2, price, stock, image_url, is_available, position
  FROM public.product_variants WHERE product_id = p_from;
$$;
REVOKE ALL ON FUNCTION public.duplicate_product_extras(uuid, uuid) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  src text := pg_get_functiondef('public.duplicate_product(uuid)'::regprocedure);
  out text;
BEGIN
  out := replace(src, 'RETURN new_id;', 'PERFORM public.duplicate_product_extras(p_product_id, new_id);
  RETURN new_id;');
  IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar duplicate_product'; END IF;
  EXECUTE out;
END $do$;
