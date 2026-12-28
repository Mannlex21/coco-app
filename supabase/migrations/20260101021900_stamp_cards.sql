-- Tarjeta de sellos: el cliente junta sellos en un negocio y gana un premio que paga el negocio.
-- orders.subtotal no cambia (sobre él se calculan la cuota de Coco, el envío y el pedido mínimo): el premio va en
-- orders.stamp_discount y solo resta del total.

INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('stamp_enabled', 1, 'Los negocios pueden dar sellos (los premios ya ganados se respetan aunque se apague)', 'Tarjeta de sellos', 'bool', 0, 1),
  ('stamp_min_stamps', 3, 'Menos sellos que puede pedir una tarjeta', 'Mínimo de sellos', 'int', 1, 10),
  ('stamp_max_stamps', 20, 'Más sellos que puede pedir una tarjeta', 'Máximo de sellos', 'int', 10, 50)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE public.stamp_cards (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT false,
  stamps integer NOT NULL DEFAULT 10,
  min_purchase numeric(10,2) NOT NULL DEFAULT 100 CHECK (min_purchase BETWEEN 0 AND 100000),
  reward_type text NOT NULL DEFAULT 'discount' CHECK (reward_type IN ('discount', 'product')),
  reward_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (reward_amount BETWEEN 0 AND 100000),
  reward_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  -- 0 = no vencen.
  expiry_months integer NOT NULL DEFAULT 6 CHECK (expiry_months IN (0, 3, 6, 12)),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Premio ganado: copia de las reglas de ese momento, así cambiar la tarjeta no lo altera.
CREATE TABLE public.stamp_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  -- Si se borra el producto del premio, queda como descuento de lo que valía.
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  amount numeric(10,2) NOT NULL,
  label text NOT NULL,
  expires_at timestamptz,
  -- Diferida: al agendar una cita el premio se aparta antes de que exista la fila del pedido.
  used_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX stamp_rewards_order ON public.stamp_rewards (used_order_id) WHERE used_order_id IS NOT NULL;
CREATE INDEX stamp_rewards_client ON public.stamp_rewards (client_id, business_id);

CREATE TABLE public.stamp_entries (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  -- Con premio = ese sello ya se canjeó por una tarjeta llena.
  reward_id uuid REFERENCES public.stamp_rewards(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stamp_entries_client ON public.stamp_entries (client_id, business_id) WHERE reward_id IS NULL;

ALTER TABLE public.stamp_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stamp_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stamp_entries ENABLE ROW LEVEL SECURITY;
-- Sellos y premios se leen solo por las funciones de abajo.
REVOKE ALL ON public.stamp_rewards, public.stamp_entries FROM anon, authenticated;
REVOKE ALL ON public.stamp_cards FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.stamp_cards TO authenticated;
CREATE POLICY stamp_cards_read ON public.stamp_cards FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id) OR public.is_admin());
CREATE POLICY stamp_cards_insert ON public.stamp_cards FOR INSERT TO authenticated
  WITH CHECK (public.is_business_owner(business_id) OR public.is_admin());
CREATE POLICY stamp_cards_update ON public.stamp_cards FOR UPDATE TO authenticated
  USING (public.is_business_owner(business_id) OR public.is_admin())
  WITH CHECK (public.is_business_owner(business_id) OR public.is_admin());

CREATE FUNCTION public.stamp_cards_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  -- Se borró el producto del premio: la tarjeta se apaga en vez de impedir el borrado.
  IF TG_OP = 'UPDATE' AND NEW.reward_product_id IS NULL AND OLD.reward_product_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.products WHERE id = OLD.reward_product_id) THEN
    NEW.active := NEW.active AND NEW.reward_type <> 'product';
    RETURN NEW;
  END IF;
  IF NOT NEW.active THEN
    RETURN NEW;
  END IF;
  IF NEW.stamps < public.platform_setting('stamp_min_stamps') OR NEW.stamps > public.platform_setting('stamp_max_stamps') THEN
    RAISE EXCEPTION 'La tarjeta lleva de % a % sellos',
      public.platform_setting('stamp_min_stamps')::int, public.platform_setting('stamp_max_stamps')::int;
  END IF;
  IF NEW.reward_type = 'discount' AND NEW.reward_amount <= 0 THEN
    RAISE EXCEPTION 'Indica de cuánto es el descuento del premio';
  END IF;
  IF NEW.reward_type = 'product' AND NOT EXISTS (
    SELECT 1 FROM public.products WHERE id = NEW.reward_product_id AND business_id = NEW.business_id) THEN
    RAISE EXCEPTION 'Elige el producto del premio';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stamp_cards_check BEFORE INSERT OR UPDATE ON public.stamp_cards
  FOR EACH ROW EXECUTE FUNCTION public.stamp_cards_check();

CREATE FUNCTION public.stamp_label(p_amount numeric, p_product uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT name || ' gratis' FROM public.products WHERE id = p_product),
    '$' || regexp_replace(to_char(p_amount, 'FM999999990.00'), '\.00$', '') || ' de descuento')
$$;

REVOKE ALL ON FUNCTION public.stamp_label(numeric, uuid) FROM PUBLIC, anon, authenticated;

-- ---------- El pedido ----------
ALTER TABLE public.orders
  ADD COLUMN use_reward boolean NOT NULL DEFAULT false,
  ADD COLUMN stamp_discount numeric(10,2) NOT NULL DEFAULT 0 CHECK (stamp_discount >= 0);

-- Corre al final (zzz): otras funciones recalculan el total sin saber del premio y aquí se le vuelve a restar.
CREATE FUNCTION public.orders_stamp_total() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.stamp_discount := least(NEW.stamp_discount, NEW.subtotal);
  NEW.deposit_amount := least(NEW.deposit_amount, NEW.subtotal - NEW.stamp_discount);
  NEW.total := NEW.subtotal + NEW.delivery_cost - NEW.stamp_discount
    - CASE WHEN NEW.fulfillment <> 'service' AND NEW.deposit_paid_at IS NOT NULL THEN NEW.deposit_amount ELSE 0 END;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_zzz_stamp BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW WHEN (NEW.stamp_discount > 0) EXECUTE FUNCTION public.orders_stamp_total();

-- La app solo pide usar el premio (use_reward); el monto lo escribe la base.
CREATE OR REPLACE FUNCTION public.orders_system_columns_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    -- Con una fecha futura, un pedido con tarjeta sin pagar no vencía nunca.
    NEW.created_at := now();
    NEW.has_alcohol := false;
    NEW.stamp_discount := 0;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.orders_system_columns() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND
     ROW(NEW.created_at, NEW.has_alcohol, NEW.offer_until, NEW.no_driver_at, NEW.in_transit_at, NEW.report_available_at, NEW.assigned_at,
         NEW.started_at, NEW.auto_closed_at, NEW.client_says_received_at, NEW.driver_fee, NEW.driver_fee_extra, NEW.shipping_credit,
         NEW.use_reward, NEW.stamp_discount)
     IS DISTINCT FROM
     ROW(OLD.created_at, OLD.has_alcohol, OLD.offer_until, OLD.no_driver_at, OLD.in_transit_at, OLD.report_available_at, OLD.assigned_at,
         OLD.started_at, OLD.auto_closed_at, OLD.client_says_received_at, OLD.driver_fee, OLD.driver_fee_extra, OLD.shipping_credit,
         OLD.use_reward, OLD.stamp_discount) THEN
    RAISE EXCEPTION 'Ese dato del pedido solo lo escribe el sistema';
  END IF;
  RETURN NEW;
END $$;

-- Aparta el premio para un pedido y devuelve cuánto descuenta. p_prices: {producto: precio} de lo que lleva el pedido.
CREATE FUNCTION public.stamp_redeem(p_order uuid, p_client uuid, p_business uuid, p_prices jsonb, p_max numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.stamp_rewards;
  v numeric;
BEGIN
  SELECT * INTO r FROM public.stamp_rewards WHERE used_order_id = p_order;
  IF NOT FOUND THEN
    -- Mismo orden con el que my_stamp_cards muestra el premio listo.
    SELECT * INTO r FROM public.stamp_rewards
    WHERE client_id = p_client AND business_id = p_business AND used_order_id IS NULL
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY expires_at NULLS LAST, created_at, id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No tienes un premio disponible en este negocio';
    END IF;
    UPDATE public.stamp_rewards SET used_order_id = p_order WHERE id = r.id;
  END IF;
  v := CASE WHEN r.product_id IS NULL THEN r.amount ELSE (p_prices ->> r.product_id::text)::numeric END;
  IF v IS NULL THEN
    RAISE EXCEPTION 'Agrega al pedido lo de tu premio: %', r.label;
  END IF;
  v := least(v, p_max);
  IF v <= 0 THEN
    RAISE EXCEPTION 'El premio no se puede usar en este pedido';
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.stamp_redeem(uuid, uuid, uuid, jsonb, numeric) FROM PUBLIC, anon, authenticated;

-- Pedidos de productos: el total se arma al agregar los artículos, ahí se aplica el premio.
CREATE OR REPLACE FUNCTION public.order_items_resync_total()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
DECLARE
  v_order uuid;
  ord record;
  p record;
  biz record;
  sub numeric;
  dep numeric;
  disc numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  FOR v_order IN SELECT DISTINCT order_id FROM new_rows LOOP
    SELECT business_id, client_id, kind, fulfillment, delivery_location, delivery_municipality_key, scheduled_for,
           use_reward, payment_method INTO ord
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

    SELECT * INTO p FROM public.delivery_pricing(ord.business_id, ord.fulfillment, sub, ord.delivery_location,
                                                 ord.delivery_municipality_key);
    disc := 0;
    IF ord.use_reward THEN
      -- Con envío gratis, lo que queda debe alcanzar para lo que cobra el repartidor.
      disc := public.stamp_redeem(v_order, ord.client_id, ord.business_id,
        (SELECT jsonb_object_agg(product_id, price) FROM (
           SELECT i.product_id, min(i.price_at_order) AS price FROM public.order_items i
           WHERE i.order_id = v_order AND i.product_id IS NOT NULL GROUP BY i.product_id) x),
        sub - CASE WHEN p.free_shipping THEN p.driver_fee ELSE 0 END);
      IF ord.payment_method = 'card' AND sub - disc + p.delivery_cost <= 0 THEN
        RAISE EXCEPTION 'Con tu premio no queda nada por cobrar: elige pago en efectivo';
      END IF;
    END IF;
    dep := CASE WHEN ord.scheduled_for IS NOT NULL THEN round((sub - disc) * biz.pct / 100.0, 2) * public.platform_setting('pay_order_transfer') ELSE 0 END;

    PERFORM set_config('coco.order_items_action', 'on', true);
    UPDATE public.orders
    SET subtotal = sub,
        stamp_discount = disc,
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

-- Citas: book_service gana p_use_reward (las apps anteriores no lo mandan).
DO $do$
DECLARE
  src text := replace(pg_get_functiondef('public.book_service(uuid,jsonb,timestamptz,text,text,jsonb,text,uuid)'::regprocedure), E'\r', '');
  out text;
BEGIN
  out := replace(src, 'p_request_id uuid DEFAULT NULL::uuid)', 'p_request_id uuid DEFAULT NULL::uuid, p_use_reward boolean DEFAULT false)');
  out := replace(out, E'  oid uuid;\n', E'  oid uuid;\n  new_id uuid := gen_random_uuid();\n  disc numeric := 0;\n');
  out := replace(out, '  -- El trigger orders_check_business valida', E'  IF p_use_reward THEN\n'
    || E'    disc := public.stamp_redeem(new_id, uid, p_business,\n'
    || E'      (SELECT jsonb_object_agg(p.id, p.price) FROM public.products p\n'
    || E'       WHERE p.business_id = p_business AND p.id IN (SELECT (x->>''product_id'')::uuid FROM jsonb_array_elements(p_items) x)),\n'
    || E'      subtotal);\n'
    || E'  END IF;\n\n'
    || '  -- El trigger orders_check_business valida');
  out := replace(out, 'duration_minutes, total_is_estimate, request_id', 'duration_minutes, total_is_estimate, request_id, id, use_reward, stamp_discount');
  out := replace(out, 'minutes, estimate, p_request_id', 'minutes, estimate, p_request_id, new_id, p_use_reward, disc');
  IF position('p_use_reward, disc' IN out) = 0 OR position('public.stamp_redeem' IN out) = 0
     OR position('new_id uuid' IN out) = 0 OR position('p_use_reward boolean' IN out) = 0
     OR position('id, use_reward, stamp_discount' IN out) = 0 THEN
    RAISE EXCEPTION 'No se pudo actualizar book_service';
  END IF;
  DROP FUNCTION public.book_service(uuid, jsonb, timestamptz, text, text, jsonb, text, uuid);
  EXECUTE out;
END $do$;
REVOKE ALL ON FUNCTION public.book_service(uuid, jsonb, timestamptz, text, text, jsonb, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_service(uuid, jsonb, timestamptz, text, text, jsonb, text, uuid, boolean) TO authenticated, service_role;

-- ---------- Ganar y devolver ----------
CREATE FUNCTION public.orders_stamp_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c public.stamp_cards;
  reward uuid;
BEGIN
  IF NEW.status = 'cancelled' THEN
    UPDATE public.stamp_rewards SET used_order_id = NULL WHERE used_order_id = NEW.id;
    RETURN NULL;
  END IF;
  SELECT * INTO c FROM public.stamp_cards WHERE business_id = NEW.business_id AND active;
  IF NOT FOUND OR NEW.client_id IS NULL OR public.platform_setting('stamp_enabled') <> 1
     OR NEW.subtotal - NEW.stamp_discount < c.min_purchase THEN
    RETURN NULL;
  END IF;
  -- Dos entregas al mismo tiempo no deben llenar dos veces la misma tarjeta.
  PERFORM pg_advisory_xact_lock(hashtext(NEW.client_id::text || NEW.business_id::text));
  -- Vencen tras el plazo sin compras.
  IF c.expiry_months > 0 AND (SELECT max(created_at) FROM public.stamp_entries
       WHERE client_id = NEW.client_id AND business_id = NEW.business_id AND reward_id IS NULL)
     < now() - make_interval(months => c.expiry_months) THEN
    DELETE FROM public.stamp_entries WHERE client_id = NEW.client_id AND business_id = NEW.business_id AND reward_id IS NULL;
  END IF;
  INSERT INTO public.stamp_entries (order_id, business_id, client_id)
  VALUES (NEW.id, NEW.business_id, NEW.client_id) ON CONFLICT (order_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF (SELECT count(*) FROM public.stamp_entries
      WHERE client_id = NEW.client_id AND business_id = NEW.business_id AND reward_id IS NULL) < c.stamps THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.stamp_rewards (business_id, client_id, product_id, amount, label, expires_at)
  SELECT NEW.business_id, NEW.client_id, x.product_id, x.amount, public.stamp_label(x.amount, x.product_id),
         CASE WHEN c.expiry_months > 0 THEN now() + make_interval(months => c.expiry_months) END
  FROM (SELECT CASE WHEN c.reward_type = 'product' THEN c.reward_product_id END AS product_id,
               CASE WHEN c.reward_type = 'product'
                    THEN coalesce((SELECT price FROM public.products WHERE id = c.reward_product_id), 0)
                    ELSE c.reward_amount END AS amount) x
  RETURNING id INTO reward;
  UPDATE public.stamp_entries SET reward_id = reward WHERE order_id IN (
    SELECT order_id FROM public.stamp_entries
    WHERE client_id = NEW.client_id AND business_id = NEW.business_id AND reward_id IS NULL
    ORDER BY created_at, order_id LIMIT c.stamps);
  RETURN NULL;
END $$;
CREATE TRIGGER orders_stamp_status AFTER UPDATE ON public.orders FOR EACH ROW
  WHEN (NEW.kind = 'business' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('delivered', 'cancelled'))
  EXECUTE FUNCTION public.orders_stamp_status();

-- ---------- Lo que ven las apps ----------
-- Tarjetas del cliente. Con p_business, también la de ese negocio aunque aún no tenga sellos.
CREATE FUNCTION public.my_stamp_cards(p_business uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(x.card ORDER BY x.ready DESC, x.stamps DESC, x.name), '[]'::jsonb)
  FROM (
    SELECT b.name, s.n AS stamps, r.n > 0 AS ready, jsonb_build_object(
      'businessId', b.id, 'businessName', b.name, 'logoUrl', b."logoUrl",
      'active', coalesce(c.active, false) AND public.platform_setting('stamp_enabled') = 1,
      'stamps', least(s.n, coalesce(c.stamps, s.n)), 'required', coalesce(c.stamps, 0),
      'minPurchase', coalesce(c.min_purchase, 0),
      'rewardLabel', public.stamp_label(c.reward_amount, CASE WHEN c.reward_type = 'product' THEN c.reward_product_id END),
      'rewards', r.n, 'reward', r.first) AS card
    FROM public.businesses b
    LEFT JOIN public.stamp_cards c ON c.business_id = b.id
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS n FROM public.stamp_entries e
      WHERE e.business_id = b.id AND e.client_id = auth.uid() AND e.reward_id IS NULL
        AND (coalesce(c.expiry_months, 0) = 0 OR (SELECT max(created_at) FROM public.stamp_entries m
             WHERE m.business_id = b.id AND m.client_id = auth.uid() AND m.reward_id IS NULL)
             >= now() - make_interval(months => c.expiry_months))
    ) s
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS n, (jsonb_agg(jsonb_build_object(
          'label', w.label, 'productId', w.product_id, 'amount', w.amount, 'expiresAt', w.expires_at)
          ORDER BY w.expires_at NULLS LAST, w.created_at, w.id)) -> 0 AS first
      FROM public.stamp_rewards w
      WHERE w.business_id = b.id AND w.client_id = auth.uid() AND w.used_order_id IS NULL
        AND (w.expires_at IS NULL OR w.expires_at > now())
    ) r
    WHERE (p_business IS NULL AND (s.n > 0 OR r.n > 0))
       OR (b.id = p_business AND (s.n > 0 OR r.n > 0 OR (c.active AND public.platform_setting('stamp_enabled') = 1)))
  ) x
$$;
REVOKE ALL ON FUNCTION public.my_stamp_cards(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_stamp_cards(uuid) TO authenticated;

CREATE FUNCTION public.stamp_stats(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (public.is_business_owner(p_business) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Sin permiso';
  END IF;
  RETURN jsonb_build_object(
    'clients', (SELECT count(*) FROM (
       SELECT client_id FROM public.stamp_entries WHERE business_id = p_business
       UNION SELECT client_id FROM public.stamp_rewards WHERE business_id = p_business) x),
    'redeemed', (SELECT count(*) FROM public.stamp_rewards WHERE business_id = p_business AND used_order_id IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.stamp_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stamp_stats(uuid) TO authenticated;
