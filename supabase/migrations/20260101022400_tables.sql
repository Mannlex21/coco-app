-- Mesas: cuenta por mesa con mesero responsable, comandas a cocina, cobro en efectivo o terminal (Coco no procesa ese
-- pago) y pedido desde el QR de la mesa, que el mesero confirma. No paga comisión por pedido y no toca `orders`.
-- Precio y existencias salen de las mismas funciones que los pedidos.

-- ---------- Precio y existencias de un renglón (pedidos y mesas) ----------
-- Precio base y extras validados contra el catálogo. Lo que manda la app solo dice qué eligió.
CREATE FUNCTION public.price_line(p_product uuid, p_variant uuid, p_quantity integer, p_modifiers jsonb,
                                  OUT price numeric, OUT modifiers jsonb)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod record;
  opt record;
  grp record;
  m jsonb;
  mods jsonb := '[]'::jsonb;
  picked integer;
BEGIN
  SELECT p.price, p.price_tiers INTO prod FROM public.products p WHERE p.id = p_product;

  -- Precio propio de la variante; si no tiene, el del producto con su escalon de mayoreo.
  SELECT v.price INTO price FROM public.product_variants v WHERE v.id = p_variant AND v.product_id = p_product;
  IF price IS NULL THEN
    SELECT least(prod.price, (t->>'price')::numeric) INTO price
    FROM jsonb_array_elements(prod.price_tiers) t
    WHERE (t->>'min')::numeric <= p_quantity
    ORDER BY (t->>'min')::numeric DESC LIMIT 1;
    price := coalesce(price, prod.price);
  END IF;

  IF jsonb_typeof(p_modifiers) <> 'array' THEN
    RAISE EXCEPTION 'Extras no válidos';
  END IF;
  -- Sin grupo (apps anteriores): primero se acomodan las que solo caben en uno; las repetidas van después, antes al
  -- grupo que aún pide opciones y luego al que todavía tiene lugar. `n` guarda el orden en que llegaron.
  FOR m IN
    SELECT t.value || jsonb_build_object('n', t.n)
    FROM jsonb_array_elements(p_modifiers) WITH ORDINALITY t(value, n)
    ORDER BY CASE WHEN t.value->>'group' IS NOT NULL THEN 0 ELSE (
      SELECT count(*) FROM public.product_modifiers pm
      JOIN public.modifier_group_options go ON go.group_id = pm.modifier_group_id
      JOIN public.modifier_options o ON o.id = go.option_id
      WHERE pm.product_id = p_product AND o.name = t.value->>'name') END, t.n
  LOOP
    SELECT o.name, o.extra_price, g.id AS group_id INTO opt
    FROM public.product_modifiers pm
    JOIN public.modifier_groups g ON g.id = pm.modifier_group_id
    JOIN public.modifier_group_options go ON go.group_id = g.id
    JOIN public.modifier_options o ON o.id = go.option_id
    CROSS JOIN LATERAL (SELECT count(*) AS n FROM jsonb_array_elements(mods) x WHERE x->>'group' = g.id::text) c
    WHERE pm.product_id = p_product AND o.name = m->>'name' AND o.is_available AND g.is_available
      AND (m->>'group' IS NULL OR g.id::text = m->>'group')
    ORDER BY c.n >= coalesce(g.min_selectable, 0),
      coalesce(g.max_selectable, 1) > 0 AND c.n >= coalesce(g.max_selectable, 1),
      pm.position
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La opción "%" ya no está disponible', m->>'name';
    END IF;
    mods := mods || jsonb_build_array(jsonb_build_object('name', opt.name, 'price', opt.extra_price, 'group', opt.group_id, 'n', m->'n'));
  END LOOP;
  SELECT coalesce(jsonb_agg(x - 'n' ORDER BY (x->>'n')::int), '[]'::jsonb) INTO mods FROM jsonb_array_elements(mods) x;

  -- Minimo y maximo de opciones por grupo.
  FOR grp IN
    SELECT g.id, g.name, coalesce(g.min_selectable, 0) AS min_sel, coalesce(g.max_selectable, 1) AS max_sel
    FROM public.product_modifiers pm
    JOIN public.modifier_groups g ON g.id = pm.modifier_group_id
    WHERE pm.product_id = p_product AND g.is_available
  LOOP
    SELECT count(*) INTO picked FROM jsonb_array_elements(mods) x WHERE x->>'group' = grp.id::text;
    IF picked < grp.min_sel THEN
      RAISE EXCEPTION 'Elige al menos % opción(es) en "%"', grp.min_sel, grp.name;
    END IF;
    IF grp.max_sel > 0 AND picked > grp.max_sel THEN
      RAISE EXCEPTION 'Elige máximo % opción(es) en "%"', grp.max_sel, grp.name;
    END IF;
  END LOOP;
  modifiers := mods;
END $$;
REVOKE ALL ON FUNCTION public.price_line(uuid, uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.order_items_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  v_line record;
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
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = NEW.product_id AND business_id = ord.business_id) THEN
    RAISE EXCEPTION 'El producto no pertenece a este negocio';
  END IF;
  SELECT * INTO v_line FROM public.price_line(NEW.product_id, NEW.variant_id, NEW.quantity, NEW.selected_modifiers);
  NEW.price_at_order := v_line.price;
  NEW.selected_modifiers := v_line.modifiers;
  RETURN NEW;
END $$;

-- Valida que se pueda vender y aparta las existencias. Devuelve la variante que cuenta (NULL si no tiene).
-- El tope por pedido lo revisa quien llama: en pedidos y en mesas se cuenta distinto.
CREATE FUNCTION public.take_stock(p_product uuid, p_variant uuid, p_quantity integer) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  var public.product_variants;
  has_variants boolean;
  v_stock integer;
BEGIN
  SELECT * INTO prod FROM public.products WHERE id = p_product FOR UPDATE;
  IF NOT prod.is_available OR (prod.sold_out_until IS NOT NULL AND prod.sold_out_until > now()) THEN
    RAISE EXCEPTION '% no está disponible', prod.name;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.product_variants WHERE product_id = prod.id) INTO has_variants;
  IF has_variants THEN
    IF p_variant IS NULL THEN
      RAISE EXCEPTION 'Elige una opción de % (actualiza la app si no la ves)', prod.name;
    END IF;
    SELECT * INTO var FROM public.product_variants WHERE id = p_variant AND product_id = prod.id FOR UPDATE;
    IF NOT FOUND OR NOT var.is_available THEN
      RAISE EXCEPTION 'La opción elegida de % ya no está disponible', prod.name;
    END IF;
    v_stock := var.stock;
  ELSE
    v_stock := prod.stock;
  END IF;

  IF prod.kind = 'product' AND v_stock IS NOT NULL THEN
    IF v_stock < p_quantity THEN
      IF v_stock = 0 THEN
        RAISE EXCEPTION '% está agotado', prod.name;
      END IF;
      RAISE EXCEPTION '% solo tiene % disponibles', prod.name, v_stock;
    END IF;
    IF has_variants THEN
      UPDATE public.product_variants SET stock = stock - p_quantity WHERE id = var.id;
    ELSE
      UPDATE public.products SET stock = stock - p_quantity WHERE id = prod.id;
    END IF;
  END IF;
  RETURN var.id;
END $$;
REVOKE ALL ON FUNCTION public.take_stock(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;

-- Las mismas reglas de siempre (con los parches de adjuntos y del máximo por pedido); las existencias, en take_stock.
CREATE OR REPLACE FUNCTION public.order_items_check_product() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  prod public.products;
  ord record;
  cap integer;
BEGIN
  SELECT * INTO prod FROM public.products WHERE id = NEW.product_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  cap := coalesce(prod.max_per_order, CASE WHEN prod.attachment_kind IS NULL OR prod.attachment_count = 'manual'
    THEN public.platform_setting('order_max_quantity_per_item')::integer ELSE 999 END);
  IF NEW.quantity + coalesce((SELECT sum(i.quantity) FROM public.order_items i WHERE prod.max_per_order IS NOT NULL
       AND i.order_id = NEW.order_id AND i.product_id = NEW.product_id), 0) > cap THEN
    RAISE EXCEPTION '% permite máximo % por pedido', prod.name, cap;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT fulfillment, scheduled_for INTO ord FROM public.orders WHERE id = NEW.order_id;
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
    END IF;
  END IF;
  NEW.variant_id := public.take_stock(NEW.product_id, NEW.variant_id, NEW.quantity);
  RETURN NEW;
END $$;

-- ---------- Tablas ----------
ALTER TABLE public.kitchen_settings
  ADD COLUMN table_count integer NOT NULL DEFAULT 0 CHECK (table_count BETWEEN 0 AND 100);

CREATE TABLE public.table_codes (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  number      integer NOT NULL,
  code        text NOT NULL UNIQUE,
  PRIMARY KEY (business_id, number)
);

CREATE TABLE public.table_accounts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id       uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  number            integer NOT NULL,
  people            integer CHECK (people BETWEEN 1 AND 50),
  waiter_id         uuid REFERENCES public.users(id) ON DELETE SET NULL,
  waiter_name       text,
  status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'cancelled')),
  opened_at         timestamptz NOT NULL DEFAULT now(),
  bill_requested_at timestamptz,
  closed_at         timestamptz,
  closed_by_name    text,
  paid_method       text CHECK (paid_method IN ('cash', 'terminal')),
  total             numeric(10,2),
  received          numeric(10,2)
);
CREATE UNIQUE INDEX table_accounts_open ON public.table_accounts (business_id, number) WHERE status = 'open';
CREATE INDEX table_accounts_recent ON public.table_accounts (business_id, opened_at);

-- client: pedido desde el QR sin confirmar · sent/prep/ready: en cocina · served: en la mesa · removed: quitado.
CREATE TABLE public.table_items (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.table_accounts(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  quantity   integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  name       text NOT NULL,
  unit_price numeric(10,2) NOT NULL,  -- con extras
  modifiers  jsonb NOT NULL DEFAULT '[]'::jsonb,
  note       text CHECK (char_length(note) <= 200),
  state      text NOT NULL CHECK (state IN ('client', 'sent', 'prep', 'ready', 'served', 'removed')),
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at    timestamptz,
  ready_at   timestamptz   -- en un quitado: cuando cocina se dio por enterada
);
CREATE INDEX table_items_account ON public.table_items (account_id);

-- Todo pasa por funciones: ni la app ni el QR tocan las tablas.
ALTER TABLE public.table_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.table_codes, public.table_accounts, public.table_items FROM anon, authenticated;

-- ---------- Piezas comunes ----------
CREATE FUNCTION public.table_total(p_account uuid) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT coalesce(sum(quantity * unit_price), 0) FROM public.table_items
  WHERE account_id = p_account AND state IN ('sent', 'prep', 'ready', 'served')
$$;
REVOKE ALL ON FUNCTION public.table_total(uuid) FROM PUBLIC, anon, authenticated;

-- Quien atiende mesas ahora: el dueño y los meseros en turno.
CREATE FUNCTION public.table_staff(p_business uuid) RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT coalesce(array_agg(DISTINCT t.x), ARRAY[]::uuid[]) FROM (
    SELECT b."ownerId" AS x FROM public.businesses b WHERE b.id = p_business
    UNION
    SELECT s.user_id FROM public.business_staff s JOIN public.businesses b ON b.id = s.business_id
    WHERE s.business_id = p_business AND s.status = 'active' AND (s.permissions ->> 'tables_serve') = 'true'
      AND public.is_on_shift(s.schedule, b.timezone)
  ) t WHERE t.x IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.table_staff(uuid) FROM PUBLIC, anon, authenticated;

-- Avisa a la persona responsable; sin responsable, a todos los que atienden.
CREATE FUNCTION public.table_notify(p_account uuid, p_type text, p_title text, p_body text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts;
BEGIN
  SELECT * INTO a FROM public.table_accounts WHERE id = p_account;
  PERFORM public.send_push(
    CASE WHEN a.waiter_id IS NULL THEN public.table_staff(a.business_id) ELSE ARRAY[a.waiter_id] END,
    'Mesa ' || a.number || ': ' || p_title, p_body,
    jsonb_build_object('type', p_type, 'businessId', a.business_id, 'accountId', a.id)
  );
END $$;
REVOKE ALL ON FUNCTION public.table_notify(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

-- Agrega renglones ya validados. p_items: [{product_id, variant_id, quantity, note, modifiers:[{name, group}]}]
CREATE FUNCTION public.table_add_items(p_account uuid, p_items jsonb, p_state text, p_request uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
  item jsonb;
  prod record;
  line record;
  qty integer;
  var uuid;
BEGIN
  SELECT business_id INTO biz FROM public.table_accounts WHERE id = p_account;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Agrega al menos un platillo (máximo 40 a la vez)';
  END IF;
  -- En el mismo orden siempre, para que dos comandas a la vez no se traben al apartar existencias.
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value ->> 'product_id', value ->> 'variant_id' LOOP
    qty := (item ->> 'quantity')::integer;
    IF qty IS NULL OR qty NOT BETWEEN 1 AND 99 THEN
      RAISE EXCEPTION 'Cantidad no válida';
    END IF;
    var := (item ->> 'variant_id')::uuid;
    SELECT p.id, p.name, p.kind, p.is_available, p.sold_out_until, p.attachment_kind, p.attachment_required, p.lead_time_hours,
           coalesce(p.max_per_order, public.platform_setting('order_max_quantity_per_item')::integer) AS cap
      INTO prod FROM public.products p WHERE p.id = (item ->> 'product_id')::uuid AND p.business_id = biz;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El producto no pertenece a este negocio';
    END IF;
    IF prod.kind <> 'product' OR prod.lead_time_hours IS NOT NULL
       OR (prod.attachment_kind IS NOT NULL AND prod.attachment_required) THEN
      RAISE EXCEPTION '% no se puede pedir en mesa', prod.name;
    END IF;
    IF (SELECT sum((x ->> 'quantity')::integer) FROM jsonb_array_elements(p_items) x
        WHERE x ->> 'product_id' = item ->> 'product_id') > prod.cap THEN
      RAISE EXCEPTION '% permite máximo % por comanda', prod.name, prod.cap;
    END IF;
    IF p_state = 'client' THEN
      -- El cliente no aparta existencias: se apartan cuando el mesero confirma.
      IF NOT prod.is_available OR coalesce(prod.sold_out_until > now(), false) THEN
        RAISE EXCEPTION '% no está disponible', prod.name;
      END IF;
      IF EXISTS (SELECT 1 FROM public.product_variants WHERE product_id = prod.id) THEN
        IF NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = var AND product_id = prod.id AND is_available) THEN
          RAISE EXCEPTION 'Elige una opción de %', prod.name;
        END IF;
      ELSE
        var := NULL;
      END IF;
    ELSE
      var := public.take_stock(prod.id, var, qty);
    END IF;
    SELECT * INTO line FROM public.price_line(prod.id, var, qty, coalesce(item -> 'modifiers', '[]'::jsonb));
    INSERT INTO public.table_items (account_id, product_id, variant_id, quantity, name, unit_price, modifiers, note, state, request_id, sent_at)
    VALUES (
      p_account, prod.id, var, qty,
      prod.name || coalesce((SELECT ' · ' || concat_ws(' · ', v.value1, v.value2) FROM public.product_variants v WHERE v.id = var), ''),
      line.price + (SELECT coalesce(sum((x ->> 'price')::numeric), 0) FROM jsonb_array_elements(line.modifiers) x),
      line.modifiers, nullif(left(btrim(coalesce(item ->> 'note', '')), 200), ''), p_state, p_request,
      CASE WHEN p_state = 'sent' THEN now() END
    );
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.table_add_items(uuid, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;

-- Devuelve las existencias de un renglón que ya estaba apartado.
CREATE FUNCTION public.table_give_back(p_item uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.products p SET stock = p.stock + i.quantity FROM public.table_items i
  WHERE i.id = p_item AND i.variant_id IS NULL AND p.id = i.product_id AND p.stock IS NOT NULL AND p.kind = 'product';
  UPDATE public.product_variants v SET stock = v.stock + i.quantity FROM public.table_items i
  WHERE i.id = p_item AND v.id = i.variant_id AND v.stock IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.table_give_back(uuid) FROM PUBLIC, anon, authenticated;

-- Bloquea la cuenta abierta y comprueba que quien llama atiende mesas. `p_modify`: además es la responsable o el dueño.
CREATE FUNCTION public.table_lock(p_account uuid, p_modify boolean) RETURNS public.table_accounts
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts;
BEGIN
  SELECT * INTO a FROM public.table_accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(a.business_id, 'tables_serve') THEN
    RAISE EXCEPTION 'No tienes permiso para esta mesa';
  END IF;
  IF NOT public.kitchen_on() THEN
    RAISE EXCEPTION 'La comanda está apagada';
  END IF;
  IF a.status <> 'open' THEN
    RAISE EXCEPTION 'Esta cuenta ya se cerró';
  END IF;
  IF p_modify AND NOT public.is_business_owner(a.business_id) AND a.waiter_id IS NOT NULL AND a.waiter_id <> auth.uid() THEN
    RAISE EXCEPTION 'Esta mesa la atiende %', coalesce(a.waiter_name, 'otra persona');
  END IF;
  RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.table_lock(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- ---------- Meseros ----------
CREATE FUNCTION public.tables_floor(p_business uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.has_business_permission(p_business, 'tables_serve') THEN
    RAISE EXCEPTION 'No tienes permiso para atender mesas';
  END IF;
  RETURN jsonb_build_object(
    'on', public.kitchen_on(),
    'me', auth.uid(),
    'is_owner', public.is_business_owner(p_business),
    'can_charge', public.has_business_permission(p_business, 'tables_charge'),
    'count', coalesce((SELECT table_count FROM public.kitchen_settings WHERE business_id = p_business), 0),
    'waiters', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name) ORDER BY u.name), '[]'::jsonb)
                FROM public.users u WHERE u.id = ANY (public.table_staff(p_business))),
    'accounts', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', a.id, 'number', a.number, 'people', a.people, 'waiter_id', a.waiter_id, 'waiter_name', a.waiter_name,
          'opened_at', a.opened_at, 'bill_requested', a.bill_requested_at IS NOT NULL,
          'total', public.table_total(a.id), 'pending_client', c.client, 'in_kitchen', c.kitchen, 'ready', c.ready
        ) ORDER BY a.number), '[]'::jsonb)
      FROM public.table_accounts a
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE i.state = 'client') AS client,
               count(*) FILTER (WHERE i.state IN ('sent', 'prep')) AS kitchen,
               count(*) FILTER (WHERE i.state = 'ready') AS ready
        FROM public.table_items i WHERE i.account_id = a.id
      ) c
      WHERE a.business_id = p_business AND a.status = 'open'
    )
  );
END $$;

CREATE FUNCTION public.table_account(p_account uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts;
BEGIN
  SELECT * INTO a FROM public.table_accounts WHERE id = p_account;
  IF NOT FOUND OR NOT public.has_business_permission(a.business_id, 'tables_serve') THEN
    RAISE EXCEPTION 'No tienes permiso para esta mesa';
  END IF;
  RETURN jsonb_build_object(
    'id', a.id, 'number', a.number, 'people', a.people, 'waiter_id', a.waiter_id, 'waiter_name', a.waiter_name,
    'status', a.status, 'opened_at', a.opened_at, 'bill_requested', a.bill_requested_at IS NOT NULL,
    'total', public.table_total(a.id),
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'quantity', i.quantity, 'unit_price', i.unit_price, 'note', i.note, 'state', i.state,
        'modifiers', (SELECT coalesce(jsonb_agg(m ->> 'name'), '[]'::jsonb) FROM jsonb_array_elements(i.modifiers) m)
      ) ORDER BY i.created_at, i.id), '[]'::jsonb)
      FROM public.table_items i WHERE i.account_id = a.id AND i.state <> 'removed')
  );
END $$;

CREATE FUNCTION public.table_open(p_business uuid, p_number integer, p_people integer, p_waiter uuid DEFAULT NULL) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  who uuid := coalesce(p_waiter, auth.uid());
  account uuid;
BEGIN
  IF NOT public.has_business_permission(p_business, 'tables_serve') THEN
    RAISE EXCEPTION 'No tienes permiso para atender mesas';
  END IF;
  IF NOT public.kitchen_on() THEN
    RAISE EXCEPTION 'La comanda está apagada';
  END IF;
  IF p_number IS NULL OR p_number < 1
     OR p_number > coalesce((SELECT table_count FROM public.kitchen_settings WHERE business_id = p_business), 0) THEN
    RAISE EXCEPTION 'Esa mesa no existe';
  END IF;
  IF NOT who = ANY (public.table_staff(p_business)) THEN
    RAISE EXCEPTION 'Esa persona no atiende mesas';
  END IF;
  INSERT INTO public.table_accounts (business_id, number, people, waiter_id, waiter_name)
  VALUES (p_business, p_number, p_people, who, (SELECT name FROM public.users WHERE id = who))
  ON CONFLICT (business_id, number) WHERE status = 'open' DO NOTHING
  RETURNING id INTO account;
  IF account IS NULL THEN
    RAISE EXCEPTION 'La mesa ya está ocupada';
  END IF;
  RETURN account;
END $$;

-- Envía a cocina. p_request evita duplicar la comanda si la app reintenta.
CREATE FUNCTION public.table_send(p_account uuid, p_items jsonb, p_request uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.table_lock(p_account, true);
  IF EXISTS (SELECT 1 FROM public.table_items WHERE account_id = p_account AND request_id = p_request) THEN
    RETURN;
  END IF;
  PERFORM public.table_add_items(p_account, p_items, 'sent', p_request);
  UPDATE public.table_accounts SET
    waiter_id = coalesce(waiter_id, auth.uid()),
    waiter_name = coalesce(waiter_name, (SELECT name FROM public.users WHERE id = auth.uid()))
  WHERE id = p_account;
END $$;

-- Confirma lo que el cliente pidió desde el QR: aparta existencias y lo manda a cocina.
CREATE FUNCTION public.table_confirm(p_account uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  i public.table_items;
BEGIN
  PERFORM public.table_lock(p_account, true);
  FOR i IN SELECT * FROM public.table_items WHERE account_id = p_account AND state = 'client' ORDER BY product_id, variant_id LOOP
    IF i.product_id IS NULL THEN
      RAISE EXCEPTION '% ya no existe: quítalo', i.name;
    END IF;
    PERFORM public.take_stock(i.product_id, i.variant_id, i.quantity);
    UPDATE public.table_items SET state = 'sent', sent_at = now() WHERE id = i.id;
  END LOOP;
  UPDATE public.table_accounts SET
    waiter_id = coalesce(waiter_id, auth.uid()),
    waiter_name = coalesce(waiter_name, (SELECT name FROM public.users WHERE id = auth.uid()))
  WHERE id = p_account;
END $$;

-- Quitar: lo que no ha salido a cocina, quien atiende; lo ya enviado, solo quien puede cobrar.
CREATE FUNCTION public.table_item_remove(p_item uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  i public.table_items;
  a public.table_accounts;
BEGIN
  SELECT * INTO i FROM public.table_items WHERE id = p_item;
  a := public.table_lock(i.account_id, false);
  SELECT * INTO i FROM public.table_items WHERE id = p_item FOR UPDATE;
  IF i.state = 'removed' THEN
    RETURN;
  END IF;
  IF i.state = 'client' THEN
    PERFORM public.table_lock(i.account_id, true);
  ELSE
    IF NOT public.has_business_permission(a.business_id, 'tables_charge') THEN
      RAISE EXCEPTION 'Para quitar algo que ya está en cocina se necesita permiso de cobro';
    END IF;
    PERFORM public.table_give_back(i.id);
    PERFORM public.log_business_activity(a.business_id, 'table_item_removed', NULL,
      jsonb_build_object('table', a.number, 'item', i.quantity || '× ' || i.name));
  END IF;
  UPDATE public.table_items SET state = 'removed',
    ready_at = CASE WHEN i.state IN ('sent', 'prep') THEN NULL ELSE now() END
  WHERE id = i.id;
END $$;

-- Lo que cocina dio por listo ya está en la mesa.
CREATE FUNCTION public.table_serve(p_account uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.table_lock(p_account, true);
  UPDATE public.table_items SET state = 'served' WHERE account_id = p_account AND state = 'ready';
END $$;

CREATE FUNCTION public.table_pass(p_account uuid, p_waiter uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts := public.table_lock(p_account, true);
BEGIN
  IF p_waiter IS NULL OR NOT p_waiter = ANY (public.table_staff(a.business_id)) THEN
    RAISE EXCEPTION 'Esa persona no atiende mesas';
  END IF;
  UPDATE public.table_accounts SET waiter_id = p_waiter, waiter_name = (SELECT name FROM public.users WHERE id = p_waiter)
  WHERE id = p_account;
  IF p_waiter <> auth.uid() THEN
    PERFORM public.table_notify(p_account, 'table_passed', 'ahora es tuya', 'Te pasaron esta mesa.');
  END IF;
END $$;

CREATE FUNCTION public.table_charge(p_account uuid, p_method text, p_total numeric, p_received numeric DEFAULT NULL) RETURNS numeric
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts := public.table_lock(p_account, false);
  due numeric := public.table_total(p_account);
BEGIN
  IF NOT public.has_business_permission(a.business_id, 'tables_charge') THEN
    RAISE EXCEPTION 'No tienes permiso para cobrar';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('cash', 'terminal') THEN
    RAISE EXCEPTION 'Elige efectivo o terminal';
  END IF;
  IF due <= 0 THEN
    RAISE EXCEPTION 'La cuenta está vacía';
  END IF;
  -- Lo que vio quien cobra debe ser lo que hay: si algo cambió, que vuelva a mirar.
  IF p_total IS DISTINCT FROM due THEN
    RAISE EXCEPTION 'La cuenta cambió. Revísala y vuelve a cobrar';
  END IF;
  IF p_method = 'cash' AND (p_received IS NULL OR p_received < due) THEN
    RAISE EXCEPTION 'El efectivo recibido no alcanza';
  END IF;
  UPDATE public.table_items SET state = 'removed', ready_at = now() WHERE account_id = p_account AND state = 'client';
  UPDATE public.table_items SET state = 'served' WHERE account_id = p_account AND state = 'ready';
  UPDATE public.table_accounts SET
    status = 'paid', paid_method = p_method, total = due, received = CASE WHEN p_method = 'cash' THEN p_received END,
    closed_at = now(), closed_by_name = (SELECT name FROM public.users WHERE id = auth.uid())
  WHERE id = p_account;
  PERFORM public.log_business_activity(a.business_id, 'table_charged', NULL,
    jsonb_build_object('table', a.number, 'total', due, 'method', p_method));
  RETURN CASE WHEN p_method = 'cash' THEN p_received - due ELSE 0 END;
END $$;

-- Cerrar sin cobrar: quien puede cobrar, cualquiera; el mesero, la suya y solo si nada ha ido a cocina.
CREATE FUNCTION public.table_cancel(p_account uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a public.table_accounts := public.table_lock(p_account, false);
  i record;
  had boolean := public.table_total(p_account) > 0;
BEGIN
  IF NOT public.has_business_permission(a.business_id, 'tables_charge') THEN
    PERFORM public.table_lock(p_account, true);
    IF had THEN
      RAISE EXCEPTION 'La cuenta ya tiene platillos: para cerrarla sin cobrar se necesita permiso de cobro';
    END IF;
  END IF;
  FOR i IN SELECT id FROM public.table_items WHERE account_id = p_account AND state NOT IN ('client', 'removed') LOOP
    PERFORM public.table_give_back(i.id);
  END LOOP;
  UPDATE public.table_items SET state = 'removed', ready_at = CASE WHEN state IN ('sent', 'prep') THEN NULL ELSE now() END
  WHERE account_id = p_account AND state <> 'removed';
  UPDATE public.table_accounts SET status = 'cancelled', closed_at = now(),
    closed_by_name = (SELECT name FROM public.users WHERE id = auth.uid())
  WHERE id = p_account;
  IF had THEN
    PERFORM public.log_business_activity(a.business_id, 'table_cancelled', NULL, jsonb_build_object('table', a.number));
  END IF;
END $$;

-- ---------- QR de las mesas (dueño) ----------
CREATE FUNCTION public.table_code_new() RETURNS text
  LANGUAGE sql SET search_path = ''
  AS $$ SELECT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) $$;
REVOKE ALL ON FUNCTION public.table_code_new() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.table_codes_list(p_business uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  n integer := coalesce((SELECT table_count FROM public.kitchen_settings WHERE business_id = p_business), 0);
BEGIN
  IF NOT public.is_business_owner(p_business) THEN
    RAISE EXCEPTION 'Solo el dueño puede ver los códigos de las mesas';
  END IF;
  INSERT INTO public.table_codes (business_id, number, code)
  SELECT p_business, x, public.table_code_new() FROM generate_series(1, n) x
  ON CONFLICT (business_id, number) DO NOTHING;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('number', number, 'code', code) ORDER BY number), '[]'::jsonb)
          FROM public.table_codes WHERE business_id = p_business AND number <= n);
END $$;

CREATE FUNCTION public.table_code_renew(p_business uuid, p_number integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_business_owner(p_business) THEN
    RAISE EXCEPTION 'Solo el dueño puede cambiar el código';
  END IF;
  UPDATE public.table_codes SET code = public.table_code_new() WHERE business_id = p_business AND number = p_number;
END $$;

-- ---------- El cliente en la mesa (sin cuenta) ----------
CREATE FUNCTION public.table_of_code(p_code text, OUT business_id uuid, OUT number integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT c.business_id, c.number FROM public.table_codes c
  JOIN public.businesses b ON b.id = c.business_id AND b.status = 'active'
  JOIN public.kitchen_settings k ON k.business_id = c.business_id AND c.number <= k.table_count
  WHERE c.code = upper(btrim(p_code)) AND public.kitchen_on()
$$;
REVOKE ALL ON FUNCTION public.table_of_code(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.table_public(p_code text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t record;
  a public.table_accounts;
BEGIN
  SELECT * INTO t FROM public.table_of_code(p_code);
  IF t.business_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO a FROM public.table_accounts x WHERE x.business_id = t.business_id AND x.number = t.number AND x.status = 'open';
  RETURN jsonb_build_object(
    'business_id', t.business_id,
    'business', (SELECT name FROM public.businesses WHERE id = t.business_id),
    'timezone', (SELECT timezone FROM public.businesses WHERE id = t.business_id),
    'number', t.number,
    'bill_requested', a.bill_requested_at IS NOT NULL,
    'total', coalesce(public.table_total(a.id), 0),
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'name', i.name, 'quantity', i.quantity, 'unit_price', i.unit_price, 'state', i.state,
        'modifiers', (SELECT coalesce(jsonb_agg(m ->> 'name'), '[]'::jsonb) FROM jsonb_array_elements(i.modifiers) m)
      ) ORDER BY i.created_at, i.id), '[]'::jsonb)
      FROM public.table_items i WHERE i.account_id = a.id AND i.state <> 'removed')
  );
END $$;

-- El pedido del cliente no llega a cocina: el mesero lo confirma.
CREATE FUNCTION public.table_public_order(p_code text, p_items jsonb, p_request uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t record;
  account uuid;
  waiting integer;
BEGIN
  SELECT * INTO t FROM public.table_of_code(p_code);
  IF t.business_id IS NULL THEN
    RAISE EXCEPTION 'Este código de mesa ya no sirve. Avisa al mesero';
  END IF;
  INSERT INTO public.table_accounts (business_id, number) VALUES (t.business_id, t.number)
  ON CONFLICT (business_id, number) WHERE status = 'open' DO NOTHING;
  SELECT id INTO account FROM public.table_accounts
  WHERE business_id = t.business_id AND number = t.number AND status = 'open' FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.table_items WHERE account_id = account AND request_id = p_request) THEN
    RETURN;
  END IF;
  SELECT count(*) INTO waiting FROM public.table_items WHERE account_id = account AND state = 'client';
  IF waiting + coalesce(jsonb_array_length(p_items), 0) > 30
     OR (SELECT count(DISTINCT request_id) FROM public.table_items
         WHERE account_id = account AND created_at > now() - interval '10 minutes' AND sent_at IS NULL) >= 5 THEN
    RAISE EXCEPTION 'Ya hay mucho por confirmar. Espera al mesero';
  END IF;
  PERFORM public.table_add_items(account, p_items, 'client', p_request);
  IF waiting = 0 THEN
    PERFORM public.table_notify(account, 'table_order', 'pide desde el QR', 'Revisa el pedido y confírmalo.');
  END IF;
END $$;

CREATE FUNCTION public.table_public_bill(p_code text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t record;
  account uuid;
BEGIN
  SELECT * INTO t FROM public.table_of_code(p_code);
  UPDATE public.table_accounts SET bill_requested_at = now()
  WHERE business_id = t.business_id AND number = t.number AND status = 'open' AND bill_requested_at IS NULL
  RETURNING id INTO account;
  IF account IS NOT NULL THEN
    PERFORM public.table_notify(account, 'table_bill', 'pide la cuenta', 'El cliente la pidió desde el QR.');
  END IF;
END $$;

-- ---------- Cocina: además de pedidos, comandas de mesa ----------
ALTER FUNCTION public.kitchen_feed(text) RENAME TO kitchen_feed_orders;
ALTER FUNCTION public.kitchen_item_set(text, uuid, uuid, text) RENAME TO kitchen_item_set_order;
ALTER FUNCTION public.kitchen_order_done(text, uuid, boolean) RENAME TO kitchen_order_done_order;
REVOKE ALL ON FUNCTION public.kitchen_feed_orders(text), public.kitchen_item_set_order(text, uuid, uuid, text),
  public.kitchen_order_done_order(text, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Una tarjeta por mesa: lo pendiente (y lo quitado sin enterarse); sin pendientes, lo que salió hace poco.
CREATE FUNCTION public.kitchen_tables(p_business uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  WITH i AS (
    SELECT i.*, a.number, a.people, a.waiter_name, a.status AS account_status,
           min(i.sent_at) OVER (PARTITION BY i.account_id) AS first_sent,
           min(i.sent_at) FILTER (WHERE i.state IN ('sent', 'prep')) OVER (PARTITION BY i.account_id) AS pending_since,
           coalesce(bool_or(i.state IN ('sent', 'prep') OR (i.state = 'removed' AND i.ready_at IS NULL))
                    OVER (PARTITION BY i.account_id), false) AS open
    FROM public.table_items i JOIN public.table_accounts a ON a.id = i.account_id
    WHERE a.business_id = p_business AND a.opened_at > now() - interval '24 hours' AND i.sent_at IS NOT NULL
  ), shown AS (
    SELECT * FROM i WHERE CASE
      WHEN open THEN state IN ('sent', 'prep') OR (state = 'removed' AND ready_at IS NULL)
                     OR (state = 'ready' AND sent_at >= pending_since)
      ELSE state IN ('ready', 'served') AND ready_at > now() - interval '12 hours'
    END
  ), tickets AS (
    SELECT jsonb_build_object(
        'id', account_id, 'fulfillment', 'table', 'table', number, 'people', people, 'waiter', waiter_name,
        'done', NOT open,
        'cancelled', bool_and(state = 'removed'),
        'can_return', NOT open AND bool_or(state = 'ready'),
        'accepted_at', coalesce(min(sent_at) FILTER (WHERE state IN ('sent', 'prep')), min(sent_at)),
        'scheduled_for', NULL, 'notes', NULL, 'deposit_pending', false,
        'items', jsonb_agg(jsonb_build_object(
            'id', s.id, 'name', s.name, 'quantity', s.quantity, 'note', s.note,
            'section', (SELECT sec.name FROM public.product_sections ps JOIN public.sections sec ON sec.id = ps.section_id
                        WHERE ps.product_id = s.product_id ORDER BY sec.position LIMIT 1),
            'modifiers', (SELECT coalesce(jsonb_agg(m ->> 'name'), '[]'::jsonb) FROM jsonb_array_elements(s.modifiers) m),
            'attachment', false, 'new', sent_at > first_sent, 'removed', state = 'removed',
            'state', CASE state WHEN 'prep' THEN 'prep' WHEN 'ready' THEN 'ready' WHEN 'served' THEN 'ready' END
          ) ORDER BY sent_at, created_at, s.id)
      ) AS t
    FROM shown s GROUP BY account_id, number, people, waiter_name, open
  )
  SELECT coalesce(jsonb_agg(t ORDER BY t ->> 'accepted_at'), '[]'::jsonb) FROM tickets
$$;
REVOKE ALL ON FUNCTION public.kitchen_tables(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.kitchen_feed(p_token text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  feed jsonb := public.kitchen_feed_orders(p_token);
BEGIN
  IF feed ->> 'state' <> 'ok' THEN
    RETURN feed;
  END IF;
  RETURN jsonb_set(feed, '{orders}', (
    SELECT coalesce(jsonb_agg(x ORDER BY (x ->> 'accepted_at')::timestamptz), '[]'::jsonb)
    FROM jsonb_array_elements((feed -> 'orders') || public.kitchen_tables(public.kitchen_business(p_token))) x
  ));
END $$;

-- ¿Es una cuenta de mesa de este negocio? La bloquea para que cocina y mesero no se pisen.
CREATE FUNCTION public.kitchen_table(p_business uuid, p_id uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM 1 FROM public.table_accounts WHERE id = p_id AND business_id = p_business FOR UPDATE;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.kitchen_table(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.kitchen_item_set(p_token text, p_order uuid, p_item uuid, p_state text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid := public.kitchen_business(p_token);
  target text := CASE p_state WHEN '' THEN 'sent' ELSE p_state END;
  touched integer;
BEGIN
  IF NOT public.kitchen_table(biz, p_order) THEN
    PERFORM public.kitchen_item_set_order(p_token, p_order, p_item, p_state);
    RETURN;
  END IF;
  IF p_state IS NULL OR p_state NOT IN ('', 'prep', 'ready') THEN
    RAISE EXCEPTION 'Estado no válido';
  END IF;
  UPDATE public.table_items SET state = target, ready_at = CASE WHEN target = 'ready' THEN now() END
  WHERE account_id = p_order AND (p_item IS NULL OR id = p_item) AND state IN ('sent', 'prep', 'ready') AND state <> target;
  GET DIAGNOSTICS touched = ROW_COUNT;
  IF touched > 0 AND target = 'ready'
     AND NOT EXISTS (SELECT 1 FROM public.table_items WHERE account_id = p_order AND state IN ('sent', 'prep')) THEN
    PERFORM public.table_notify(p_order, 'table_ready', 'comanda lista', 'Ya puedes llevarla.');
  END IF;
END $$;

-- p_items: lo que mostraba la tarjeta, para no dar por listo algo que llegó después.
CREATE FUNCTION public.kitchen_order_done(p_token text, p_order uuid, p_done boolean, p_items uuid[] DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid := public.kitchen_business(p_token);
  touched integer;
BEGIN
  IF NOT public.kitchen_table(biz, p_order) THEN
    PERFORM public.kitchen_order_done_order(p_token, p_order, p_done);
    RETURN;
  END IF;
  IF NOT coalesce(p_done, false) THEN
    -- «Regresar» deshace la última tanda lista que aún no se sirve.
    UPDATE public.table_items SET state = 'sent', ready_at = NULL
    WHERE account_id = p_order AND state = 'ready'
      AND ready_at = (SELECT max(ready_at) FROM public.table_items WHERE account_id = p_order AND state = 'ready');
    RETURN;
  END IF;
  UPDATE public.table_items SET ready_at = now()
  WHERE account_id = p_order AND state = 'removed' AND ready_at IS NULL AND (p_items IS NULL OR id = ANY (p_items));
  UPDATE public.table_items SET state = 'ready', ready_at = now()
  WHERE account_id = p_order AND state IN ('sent', 'prep') AND (p_items IS NULL OR id = ANY (p_items));
  GET DIAGNOSTICS touched = ROW_COUNT;
  IF touched > 0 THEN
    PERFORM public.table_notify(p_order, 'table_ready', 'comanda lista', 'Ya puedes llevarla.');
  END IF;
END $$;

-- ---------- Permisos de las funciones ----------
REVOKE ALL ON FUNCTION public.kitchen_feed(text), public.kitchen_item_set(text, uuid, uuid, text),
  public.kitchen_order_done(text, uuid, boolean, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kitchen_feed(text), public.kitchen_item_set(text, uuid, uuid, text),
  public.kitchen_order_done(text, uuid, boolean, uuid[]) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.tables_floor(uuid), public.table_account(uuid), public.table_open(uuid, integer, integer, uuid),
  public.table_send(uuid, jsonb, uuid), public.table_confirm(uuid), public.table_item_remove(uuid), public.table_serve(uuid),
  public.table_pass(uuid, uuid), public.table_charge(uuid, text, numeric, numeric), public.table_cancel(uuid),
  public.table_codes_list(uuid), public.table_code_renew(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tables_floor(uuid), public.table_account(uuid), public.table_open(uuid, integer, integer, uuid),
  public.table_send(uuid, jsonb, uuid), public.table_confirm(uuid), public.table_item_remove(uuid), public.table_serve(uuid),
  public.table_pass(uuid, uuid), public.table_charge(uuid, text, numeric, numeric), public.table_cancel(uuid),
  public.table_codes_list(uuid), public.table_code_renew(uuid, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.table_public(text), public.table_public_order(text, jsonb, uuid), public.table_public_bill(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.table_public(text), public.table_public_order(text, jsonb, uuid), public.table_public_bill(text)
  TO anon, authenticated;

-- ---------- Los avisos de mesas van a la app de negocios ----------
DO $do$
DECLARE
  src text := pg_get_functiondef('public.notification_app(uuid,jsonb)'::regprocedure);
  out text;
BEGIN
  -- Sin el cierre del IN: así da igual si otra migración ya agregó tipos detrás.
  out := replace(src, '''staff_joined'', ''staff_status''',
    '''staff_joined'', ''staff_status'', ''table_ready'', ''table_order'', ''table_bill'', ''table_passed''');
  IF out = src THEN RAISE EXCEPTION 'No se pudo ajustar notification_app'; END IF;
  EXECUTE out;
END $do$;

NOTIFY pgrst, 'reload schema';
