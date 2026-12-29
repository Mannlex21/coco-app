-- Comanda de cocina en una pantalla enlazada: un navegador sin cuenta que el dueño vincula desde Coco Negocios.
-- La pantalla no toca tablas: solo llama funciones kitchen_* con su llave, y solo ve comandas (sin cliente ni importes).

-- Nace apagada. Cuando exista la suscripción, kitchen_on() es lo único que cambia.
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('kitchen_enabled', 0, 'Comanda de cocina: el dueño puede vincular pantallas y ver ahí sus pedidos aceptados',
   'Comanda de cocina', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;

-- Minutos de espera en que una comanda pasa a ámbar y a rojo. Sin fila valen 10 y 20.
CREATE TABLE public.kitchen_settings (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  warn_min    integer NOT NULL DEFAULT 10,
  late_min    integer NOT NULL DEFAULT 20,
  CHECK (warn_min >= 1 AND late_min > warn_min AND late_min <= 240)
);
ALTER TABLE public.kitchen_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kitchen_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.kitchen_settings TO authenticated;
CREATE POLICY kitchen_settings_owner ON public.kitchen_settings FOR ALL TO authenticated
  USING (public.is_business_owner(business_id)) WITH CHECK (public.is_business_owner(business_id));

CREATE TABLE public.kitchen_screens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash      text NOT NULL UNIQUE,
  code            text UNIQUE,   -- solo mientras no está vinculada
  code_expires_at timestamptz,
  business_id     uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  name            text NOT NULL DEFAULT 'Cocina' CHECK (char_length(name) BETWEEN 1 AND 40),
  ip              text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  linked_at       timestamptz,
  last_seen_at    timestamptz
);
CREATE INDEX kitchen_screens_business ON public.kitchen_screens (business_id);
ALTER TABLE public.kitchen_screens ENABLE ROW LEVEL SECURITY;
-- El dueño las lista y las desvincula (borra); la llave y el código nunca salen de la base.
REVOKE ALL ON public.kitchen_screens FROM anon, authenticated;
GRANT SELECT (id, business_id, name, linked_at, last_seen_at), DELETE ON public.kitchen_screens TO authenticated;
CREATE POLICY kitchen_screens_select ON public.kitchen_screens FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id));
CREATE POLICY kitchen_screens_delete ON public.kitchen_screens FOR DELETE TO authenticated
  USING (public.is_business_owner(business_id));

-- Estado de cocina de un pedido. `orders` no cambia.
CREATE TABLE public.kitchen_orders (
  order_id    uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  item_states jsonb NOT NULL DEFAULT '{}'::jsonb,   -- { id del artículo: 'prep' | 'ready' }
  done_at     timestamptz
);
ALTER TABLE public.kitchen_orders ENABLE ROW LEVEL SECURITY; -- sin políticas: solo por funciones
REVOKE ALL ON public.kitchen_orders FROM anon, authenticated;

-- Intentos fallidos al vincular, para frenar que alguien pruebe códigos.
CREATE TABLE public.kitchen_link_fails (
  user_id uuid NOT NULL,
  at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.kitchen_link_fails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kitchen_link_fails FROM anon, authenticated;

CREATE FUNCTION public.kitchen_on() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT public.platform_setting('kitchen_enabled') = 1 $$;
REVOKE ALL ON FUNCTION public.kitchen_on() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.kitchen_hash(p_token text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;
REVOKE ALL ON FUNCTION public.kitchen_hash(text) FROM PUBLIC, anon, authenticated;

-- Negocio de una pantalla vinculada, o error.
CREATE FUNCTION public.kitchen_business(p_token text) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid;
BEGIN
  SELECT business_id INTO biz FROM public.kitchen_screens WHERE token_hash = public.kitchen_hash(p_token);
  IF biz IS NULL THEN
    RAISE EXCEPTION 'Esta pantalla ya no está vinculada';
  END IF;
  IF NOT public.kitchen_on() THEN
    RAISE EXCEPTION 'La comanda de cocina está apagada';
  END IF;
  RETURN biz;
END $$;
REVOKE ALL ON FUNCTION public.kitchen_business(text) FROM PUBLIC, anon, authenticated;

-- Pantalla nueva sin vincular: llave para el navegador y código de 6 caracteres que vence en 5 minutos.
CREATE FUNCTION public.kitchen_screen_new() RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  -- 32 símbolos sin 0/O ni 1/I; los primeros bytes de un uuid v4 son aleatorios y 256 es múltiplo de 32.
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  token text := gen_random_uuid()::text || gen_random_uuid()::text;
  who text := split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1);
  bytes bytea;
  new_code text;
  expires timestamptz := now() + interval '5 minutes';
BEGIN
  DELETE FROM public.kitchen_screens WHERE business_id IS NULL AND code_expires_at < now();
  IF (SELECT count(*) >= 500 OR count(*) FILTER (WHERE ip = who) >= 10
      FROM public.kitchen_screens WHERE business_id IS NULL) THEN
    RAISE EXCEPTION 'Demasiados intentos. Espera unos minutos.';
  END IF;
  LOOP
    bytes := uuid_send(gen_random_uuid());
    SELECT string_agg(substr(abc, get_byte(bytes, i) % 32 + 1, 1), '') INTO new_code FROM generate_series(0, 5) i;
    BEGIN
      INSERT INTO public.kitchen_screens (token_hash, code, code_expires_at, ip)
      VALUES (public.kitchen_hash(token), new_code, expires, who);
      EXIT;
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END LOOP;
  RETURN jsonb_build_object('token', token, 'code', new_code, 'expires_at', expires);
END $$;

-- El dueño vincula la pantalla que muestra ese código. false = código equivocado o vencido.
CREATE FUNCTION public.kitchen_screen_link(p_code text, p_business uuid, p_name text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_business_owner(p_business) THEN
    RAISE EXCEPTION 'Solo el dueño puede vincular pantallas';
  END IF;
  IF NOT public.kitchen_on() THEN
    RAISE EXCEPTION 'La comanda de cocina está apagada';
  END IF;
  DELETE FROM public.kitchen_link_fails WHERE at < now() - interval '10 minutes';
  IF (SELECT count(*) FROM public.kitchen_link_fails WHERE user_id = auth.uid()) >= 8 THEN
    RAISE EXCEPTION 'Demasiados intentos. Espera unos minutos.';
  END IF;
  -- Máximo 3 pantallas por negocio; el bloqueo evita pasarse al vincular dos a la vez.
  PERFORM 1 FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF (SELECT count(*) FROM public.kitchen_screens WHERE business_id = p_business) >= 3 THEN
    RAISE EXCEPTION 'Ya tienes 3 pantallas vinculadas. Desvincula una para agregar otra.';
  END IF;
  UPDATE public.kitchen_screens SET
    business_id = p_business,
    name = coalesce(nullif(left(btrim(p_name), 40), ''), 'Cocina'),
    linked_at = now(), code = NULL, code_expires_at = NULL, ip = NULL
  WHERE code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
    AND business_id IS NULL AND code_expires_at > now();
  IF NOT FOUND THEN
    INSERT INTO public.kitchen_link_fails (user_id) VALUES (auth.uid());
    RETURN false;
  END IF;
  RETURN true;
END $$;

-- Lo que la pantalla consulta cada pocos segundos.
CREATE FUNCTION public.kitchen_feed(p_token text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  screen public.kitchen_screens;
  biz record;
  list jsonb;
BEGIN
  SELECT * INTO screen FROM public.kitchen_screens WHERE token_hash = public.kitchen_hash(p_token);
  IF NOT FOUND OR (screen.business_id IS NULL AND screen.code_expires_at < now()) THEN
    RETURN jsonb_build_object('state', 'expired');
  END IF;
  IF screen.business_id IS NULL THEN
    RETURN jsonb_build_object('state', 'waiting');
  END IF;
  IF NOT public.kitchen_on() THEN
    RETURN jsonb_build_object('state', 'off');
  END IF;
  UPDATE public.kitchen_screens SET last_seen_at = now()
  WHERE id = screen.id AND (last_seen_at IS NULL OR last_seen_at < now() - interval '30 seconds');
  SELECT b.name, b.timezone, coalesce(k.warn_min, 10) AS warn_min, coalesce(k.late_min, 20) AS late_min INTO biz
  FROM public.businesses b LEFT JOIN public.kitchen_settings k ON k.business_id = b.id
  WHERE b.id = screen.business_id;

  WITH recent AS (
    SELECT o.id, o.fulfillment, o.status, o.accepted_at, o.scheduled_for, o.notes, o.updated_at,
           o.deposit_amount, o.deposit_paid_at, k.done_at, coalesce(k.item_states, '{}'::jsonb) AS states
    FROM public.orders o
    LEFT JOIN public.kitchen_orders k ON k.order_id = o.id
    WHERE o.business_id = screen.business_id AND o.kind = 'business' AND o.fulfillment IN ('delivery', 'pickup')
      AND o.accepted_at IS NOT NULL
      AND coalesce(o.scheduled_for, o.accepted_at) > now() - interval '24 hours'
      -- Un encargo para otro día todavía no entra.
      AND (o.scheduled_for IS NULL
           OR (o.scheduled_for AT TIME ZONE biz.timezone)::date <= (now() AT TIME ZONE biz.timezone)::date)
  ), classed AS (
    SELECT r.*, CASE
      WHEN r.status = 'cancelled' THEN
        CASE WHEN r.done_at IS NULL AND r.updated_at > now() - interval '2 hours' THEN 'active' END
      WHEN r.done_at IS NOT NULL OR r.status IN ('ready', 'in_transit', 'delivered') THEN
        CASE WHEN coalesce(r.done_at, r.accepted_at) > now() - interval '12 hours' THEN 'done' END
      WHEN r.status IN ('accepted', 'assigned') THEN 'active'
    END AS tab
    FROM recent r
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'fulfillment', c.fulfillment,
      'done', c.tab = 'done',
      'cancelled', c.status = 'cancelled',
      -- «Regresar» solo si el pedido sigue en preparación (uno ya avisado al cliente no se deshace).
      'can_return', c.tab = 'done' AND c.status IN ('accepted', 'assigned'),
      'accepted_at', c.accepted_at,
      'scheduled_for', c.scheduled_for,
      'notes', c.notes,
      'deposit_pending', c.deposit_amount > 0 AND c.deposit_paid_at IS NULL,
      'items', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
            'id', i.id, 'name', i.name, 'quantity', i.quantity, 'note', i.note, 'section', i.section,
            'modifiers', i.modifiers, 'attachment', i.attachment, 'state', c.states ->> i.id::text
          ) ORDER BY i.position NULLS LAST, i.section, i.created_at, i.id), '[]'::jsonb)
        FROM (
          SELECT oi.id, coalesce(oi.product_name, p.name) AS name, oi.quantity, oi.note, oi.created_at,
                 s.name AS section, s.position,
                 (SELECT coalesce(jsonb_agg(m ->> 'name'), '[]'::jsonb)
                    FROM jsonb_array_elements(CASE jsonb_typeof(oi.selected_modifiers)
                                                WHEN 'array' THEN oi.selected_modifiers ELSE '[]'::jsonb END) m) AS modifiers,
                 cardinality(oi.attachment_paths) > 0 AS attachment
          FROM public.order_items oi
          LEFT JOIN public.products p ON p.id = oi.product_id
          LEFT JOIN LATERAL (
            SELECT sec.name, sec.position FROM public.product_sections ps
            JOIN public.sections sec ON sec.id = ps.section_id
            WHERE ps.product_id = oi.product_id ORDER BY sec.position LIMIT 1
          ) s ON true
          WHERE oi.order_id = c.id
        ) i)
    ) ORDER BY c.accepted_at), '[]'::jsonb)
  INTO list FROM classed c WHERE c.tab IS NOT NULL;

  RETURN jsonb_build_object('state', 'ok', 'business', biz.name, 'screen', screen.name,
    'warn_min', biz.warn_min, 'late_min', biz.late_min, 'orders', list);
END $$;

-- Marca un artículo ('', 'prep', 'ready'); p_item NULL marca todos los del pedido.
CREATE FUNCTION public.kitchen_item_set(p_token text, p_order uuid, p_item uuid, p_state text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid := public.kitchen_business(p_token);
  ids text[];
  patch jsonb;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('', 'prep', 'ready') THEN
    RAISE EXCEPTION 'Estado no válido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = p_order AND business_id = biz AND status IN ('accepted', 'assigned')) THEN
    RAISE EXCEPTION 'Este pedido ya no está en preparación';
  END IF;
  SELECT array_agg(id::text) INTO ids FROM public.order_items WHERE order_id = p_order AND (p_item IS NULL OR id = p_item);
  IF ids IS NULL THEN
    RAISE EXCEPTION 'El artículo no es de este pedido';
  END IF;
  SELECT coalesce(jsonb_object_agg(x, p_state), '{}'::jsonb) INTO patch FROM unnest(ids) x WHERE p_state <> '';
  -- Una sola sentencia: dos pantallas marcando a la vez no se pisan.
  INSERT INTO public.kitchen_orders AS k (order_id, item_states) VALUES (p_order, patch)
  ON CONFLICT (order_id) DO UPDATE SET item_states = (k.item_states - ids) || patch;
END $$;

-- «Lista» (p_done) o «Regresar». En un pedido cancelado, «Quitar» es lo mismo que «Lista», sin avisos.
CREATE FUNCTION public.kitchen_order_done(p_token text, p_order uuid, p_done boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz uuid := public.kitchen_business(p_token);
  ord record;
BEGIN
  SELECT status, fulfillment INTO ord FROM public.orders WHERE id = p_order AND business_id = biz AND kind = 'business' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El pedido no existe';
  END IF;
  IF NOT coalesce(p_done, false) THEN
    IF ord.status NOT IN ('accepted', 'assigned') THEN
      RAISE EXCEPTION 'Este pedido ya salió de cocina';
    END IF;
    UPDATE public.kitchen_orders SET done_at = NULL WHERE order_id = p_order;
    RETURN;
  END IF;
  IF ord.status NOT IN ('accepted', 'assigned', 'cancelled') THEN
    RETURN; -- ya salió de cocina
  END IF;
  INSERT INTO public.kitchen_orders AS k (order_id, done_at) VALUES (p_order, now())
  ON CONFLICT (order_id) DO UPDATE SET done_at = now() WHERE k.done_at IS NULL;
  IF NOT FOUND THEN
    RETURN; -- otra pantalla ya la marcó: no se avisa dos veces
  END IF;
  IF ord.status = 'accepted' AND ord.fulfillment = 'pickup' THEN
    -- Sin sesión, orders_guard_update deja pasar; el aviso al cliente lo manda orders_push_notify.
    UPDATE public.orders SET status = 'ready' WHERE id = p_order;
  ELSIF ord.status IN ('accepted', 'assigned') AND ord.fulfillment = 'delivery' THEN
    PERFORM public.send_push(
      public.business_notify_targets(biz, 'orders_updates'),
      'Comanda lista',
      'El pedido #' || upper(left(p_order::text, 6)) || ' ya salió de cocina',
      jsonb_build_object('type', 'kitchen_ready', 'orderId', p_order)
    );
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.kitchen_screen_new() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kitchen_feed(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kitchen_item_set(text, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kitchen_order_done(text, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kitchen_screen_link(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kitchen_screen_new() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_feed(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_item_set(text, uuid, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_order_done(text, uuid, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_screen_link(text, uuid, text) TO authenticated;
