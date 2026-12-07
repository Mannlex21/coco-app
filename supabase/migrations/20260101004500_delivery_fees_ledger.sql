-- =========================================================================================
-- Modelo de envio y cobro de la plataforma (todo fuera de la app: efectivo / SPEI manual)
--   * Se elimina el cobro de $2 por entrega a repartidores independientes: el repartidor
--     NUNCA le paga a Coco y se queda con su tarifa de envio.
--   * El negocio paga a Coco una cuota por uso de la plataforma por pedido entregado
--     (fija o %, configurable), igual para envio y para recoger en tienda.
--   * El negocio elige quien reparte: propio / independiente / ambos.
--     - independiente o ambos: el cliente paga la tarifa del admin (base + distancia, lista
--       para activarse); el repartidor la toma del efectivo que cobra.
--     - propio: el cliente paga lo que fija el negocio y el sueldo es del negocio.
--   * Envio gratis: lo fija el negocio (subtotal minimo). El cliente paga 0, pero el repartidor
--     independiente aun se queda con su parte del efectivo. Si el envio gratis lo patrocina
--     Coco, se abona al negocio en su saldo (bitacora) y se descuenta de lo que paga en el corte;
--     si lo patrocina el negocio, lo absorbe.
--   * businesses."weeklyDebt" es el saldo (positivo = debe, negativo = saldo a favor) y solo
--     cambia por ledger_add / pagos del admin; cada cambio queda en business_ledger.
-- =========================================================================================

-- ---------- 1. Limpieza del corte de $2 por entrega ----------
DROP FUNCTION IF EXISTS public.submit_settlement(date, text);
DROP FUNCTION IF EXISTS public.driver_weekly_summary(integer);
DROP FUNCTION IF EXISTS public.admin_pending_settlements();
DROP FUNCTION IF EXISTS public.admin_review_settlement(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.settlement_deadline_days();
DROP FUNCTION IF EXISTS public.driver_fee_per_delivery();
DROP TABLE IF EXISTS public.driver_settlements;

-- ---------- 2. Ajustes de la plataforma ----------
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('delivery_base_fee',          20,  'Tarifa mínima de envío (MXN) con repartidor independiente'),
  ('delivery_included_km',       3,   'Kilómetros incluidos en la tarifa mínima de envío'),
  ('delivery_fee_per_km',        0,   'MXN por km adicional de envío (0 = solo tarifa mínima)'),
  ('fee_order_fixed',            5,   'Cuota por uso de la plataforma (MXN) que paga el negocio por pedido entregado o recogido; si es mayor que 0 sustituye al porcentaje'),
  ('fee_order_percent',          0,   'Cuota por uso de la plataforma (% del subtotal) por pedido; se usa si no hay monto fijo'),
  ('coco_sponsor_enabled',       1,   'Permite envío gratis patrocinado por Coco (1 = sí, 0 = no)'),
  ('coco_sponsor_weekly_cap',    300, 'Tope semanal (MXN) de envíos gratis que Coco abona a un negocio (0 = sin tope)')
ON CONFLICT (key) DO NOTHING;

-- ---------- 3. Columnas de negocio y pedido ----------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS delivery_mode text NOT NULL DEFAULT 'both'
    CONSTRAINT businesses_delivery_mode_check CHECK (delivery_mode IN ('own', 'independent', 'both')),
  ADD COLUMN IF NOT EXISTS free_shipping_min numeric
    CONSTRAINT businesses_free_shipping_min_check CHECK (free_shipping_min IS NULL OR free_shipping_min >= 0),
  ADD COLUMN IF NOT EXISTS free_shipping_sponsor text NOT NULL DEFAULT 'business'
    CONSTRAINT businesses_free_shipping_sponsor_check CHECK (free_shipping_sponsor IN ('business', 'coco'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS driver_fee numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_shipping boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shipping_sponsor text,
  ADD COLUMN IF NOT EXISTS shipping_credit numeric(10,2) NOT NULL DEFAULT 0;

-- Solo el admin fija quien patrocina el envio gratis.
CREATE OR REPLACE FUNCTION public.businesses_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending_approval';
      NEW.plan := 'free';
      NEW."weeklyDebt" := 0;
      NEW."platformFee" := 0;
      NEW.rating := 0;
      NEW."totalOrders" := 0;
      NEW."deactivatedFrom" := NULL;
      NEW.free_shipping_sponsor := 'business';
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW."platformFee" IS DISTINCT FROM OLD."platformFee"
       OR NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt"
       OR NEW."lastPaymentDate" IS DISTINCT FROM OLD."lastPaymentDate"
       OR NEW."paymentDeadline" IS DISTINCT FROM OLD."paymentDeadline"
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW."totalOrders" IS DISTINCT FROM OLD."totalOrders"
       OR NEW."deactivatedFrom" IS DISTINCT FROM OLD."deactivatedFrom"
       OR NEW.free_shipping_sponsor IS DISTINCT FROM OLD.free_shipping_sponsor
       OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
      RAISE EXCEPTION 'No puedes modificar ese dato del negocio';
    END IF;
  END IF;

  -- Un negocio suspendido o desactivado no puede estar abierto.
  IF NEW.status IN ('suspended', 'inactive') THEN
    NEW."isOpen" := false;
  END IF;
  RETURN NEW;
END $$;

-- ---------- 4. Bitacora de saldo ----------
CREATE TABLE IF NOT EXISTS public.business_ledger (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  order_id      uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  kind          text NOT NULL CHECK (kind IN ('platform_fee', 'free_shipping_credit', 'payment', 'charge', 'adjustment')),
  amount        numeric(10,2) NOT NULL,   -- + el negocio debe más · - abono o saldo a favor
  balance_after numeric(10,2) NOT NULL,
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_ledger_business_idx ON public.business_ledger (business_id, created_at DESC);
ALTER TABLE public.business_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_ledger_select ON public.business_ledger;
CREATE POLICY business_ledger_select ON public.business_ledger FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id));

-- Cada cambio de saldo (de donde venga) deja un renglon.
CREATE OR REPLACE FUNCTION public.businesses_ledger_log() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  delta numeric := coalesce(NEW."weeklyDebt", 0) - coalesce(OLD."weeklyDebt", 0);
  k text := nullif(current_setting('coco.ledger_kind', true), '');
BEGIN
  INSERT INTO public.business_ledger (business_id, order_id, kind, amount, balance_after, note)
  VALUES (
    NEW.id,
    nullif(current_setting('coco.ledger_order', true), '')::uuid,
    coalesce(k, CASE WHEN delta > 0 THEN 'charge' ELSE 'payment' END),
    delta,
    coalesce(NEW."weeklyDebt", 0),
    nullif(current_setting('coco.ledger_note', true), '')
  );
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.businesses_ledger_log() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS businesses_ledger_log ON public.businesses;
CREATE TRIGGER businesses_ledger_log AFTER UPDATE OF "weeklyDebt" ON public.businesses
  FOR EACH ROW WHEN (NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt")
  EXECUTE FUNCTION public.businesses_ledger_log();

-- Unico camino para mover el saldo con motivo: + cargo · - abono.
CREATE OR REPLACE FUNCTION public.ledger_add(p_business uuid, p_order uuid, p_kind text, p_amount numeric, p_note text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_amount IS NULL OR p_amount = 0 THEN
    RETURN;
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  PERFORM set_config('coco.ledger_kind', p_kind, true);
  PERFORM set_config('coco.ledger_order', coalesce(p_order::text, ''), true);
  PERFORM set_config('coco.ledger_note', coalesce(p_note, ''), true);
  UPDATE public.businesses SET "weeklyDebt" = coalesce("weeklyDebt", 0) + p_amount WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
  PERFORM set_config('coco.ledger_kind', '', true);
  PERFORM set_config('coco.ledger_order', '', true);
  PERFORM set_config('coco.ledger_note', '', true);
END $$;
REVOKE ALL ON FUNCTION public.ledger_add(uuid, uuid, text, numeric, text) FROM PUBLIC, anon, authenticated;

-- El admin registra un pago recibido (puede dejar saldo a favor).
CREATE OR REPLACE FUNCTION public.admin_register_business_payment(p_business uuid, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business) THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.ledger_add(p_business, NULL, 'payment', -p_amount, 'Pago registrado');
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET "lastPaymentDate" = now() WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.admin_register_business_payment(uuid, numeric) FROM PUBLIC, anon, authenticated;

-- ---------- 5. Precio del envio ----------
-- Tarifa del repartidor independiente: minima del admin + distancia (kms extra x tarifa por km).
CREATE OR REPLACE FUNCTION public.delivery_pricing(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb)
  RETURNS TABLE (delivery_cost numeric, driver_fee numeric, free_shipping boolean, sponsor text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  km numeric;
  fee numeric;
BEGIN
  IF p_fulfillment <> 'delivery' THEN
    RETURN QUERY SELECT 0::numeric, 0::numeric, false, NULL::text;
    RETURN;
  END IF;
  SELECT "deliveryCost" AS own_cost, delivery_mode, free_shipping_min, free_shipping_sponsor, location INTO biz
  FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;

  IF biz.delivery_mode = 'own' THEN
    fee := coalesce(biz.own_cost, 0);
  ELSE
    km := coalesce(public.geo_distance_km(biz.location, p_dest), 0);
    fee := round(public.platform_setting('delivery_base_fee')
                 + public.platform_setting('delivery_fee_per_km')
                   * greatest(km - public.platform_setting('delivery_included_km'), 0), 2);
  END IF;

  free_shipping := biz.free_shipping_min IS NOT NULL AND p_subtotal >= biz.free_shipping_min;
  delivery_cost := CASE WHEN free_shipping THEN 0 ELSE fee END;
  -- Con repartidor propio el sueldo es del negocio: nada que reservar para un independiente.
  driver_fee := CASE WHEN biz.delivery_mode = 'own' THEN 0 ELSE fee END;
  sponsor := CASE
    WHEN NOT free_shipping THEN NULL
    WHEN biz.free_shipping_sponsor = 'coco' AND biz.delivery_mode <> 'own'
         AND public.platform_setting('coco_sponsor_enabled') > 0 THEN 'coco'
    ELSE 'business' END;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION public.delivery_pricing(uuid, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;

-- Lo que ve el cliente antes de pedir (la base vuelve a calcularlo al crear el pedido).
CREATE OR REPLACE FUNCTION public.delivery_quote(p_business uuid, p_fulfillment text, p_subtotal numeric, p_dest jsonb DEFAULT NULL)
  RETURNS TABLE (delivery_cost numeric, free_shipping boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT p.delivery_cost, p.free_shipping
  FROM public.delivery_pricing(p_business, p_fulfillment, p_subtotal, p_dest) p
$$;
REVOKE ALL ON FUNCTION public.delivery_quote(uuid, text, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_quote(uuid, text, numeric, jsonb) TO authenticated;

-- Fija envio, parte del repartidor y envio gratis al crear el pedido (el cliente no manda esos montos).
CREATE OR REPLACE FUNCTION public.orders_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  p record;
BEGIN
  SELECT * INTO p FROM public.delivery_pricing(NEW.business_id, NEW.fulfillment, NEW.subtotal, NEW.delivery_location);
  NEW.delivery_cost := p.delivery_cost;
  NEW.driver_fee := p.driver_fee;
  NEW.free_shipping := p.free_shipping;
  NEW.shipping_sponsor := p.sponsor;
  NEW.total := NEW.subtotal + NEW.delivery_cost;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_price() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_price ON public.orders;
-- Corre despues de orders_check_business (orden alfabetico), que ya dejo en 0 el envio de lo que no es entrega.
CREATE TRIGGER orders_price BEFORE INSERT ON public.orders
  FOR EACH ROW WHEN (NEW.kind = 'business' AND NEW.fulfillment = 'delivery')
  EXECUTE FUNCTION public.orders_price();

-- ---------- 6. Cuota del negocio y abono de envio gratis al entregar ----------
-- Una sola cuota por uso de la plataforma, sea envio o recoger en tienda.
CREATE OR REPLACE FUNCTION public.business_fee(p_subtotal numeric) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN public.platform_setting('fee_order_fixed') > 0 THEN public.platform_setting('fee_order_fixed')
              ELSE round(p_subtotal * least(public.platform_setting('fee_order_percent'), 100) / 100, 2) END
$$;
REVOKE ALL ON FUNCTION public.business_fee(numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.orders_settle_delivered() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
  cap numeric;
  used numeric;
  credit numeric := 0;
BEGIN
  fee := public.business_fee(NEW.subtotal);
  NEW.platform_fee := fee;
  PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cuota por pedido');

  -- Envio gratis de Coco: solo cuando lo llevo un independiente (con repartidor propio no hay que reembolsar).
  IF NEW.fulfillment = 'delivery' AND NEW.free_shipping AND NEW.shipping_sponsor = 'coco'
     AND NEW.driver_type = 'independent' AND NEW.driver_fee > 0 THEN
    cap := public.platform_setting('coco_sponsor_weekly_cap');
    SELECT coalesce(-sum(amount), 0) INTO used
    FROM public.business_ledger
    WHERE business_id = NEW.business_id AND kind = 'free_shipping_credit'
      AND created_at >= date_trunc('week', now() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City';
    credit := CASE WHEN cap = 0 THEN NEW.driver_fee ELSE least(NEW.driver_fee, greatest(cap - used, 0)) END;
    IF credit > 0 THEN
      NEW.shipping_credit := credit;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'free_shipping_credit', -credit, 'Envío gratis patrocinado por Coco');
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_settle_delivered() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_settle_delivered ON public.orders;
-- Debe correr despues de orders_guard_update (que prohibe tocar platform_fee desde la API).
CREATE TRIGGER orders_settle_delivered BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'delivered'
                     AND NEW.kind = 'business' AND NEW.fulfillment IN ('delivery', 'pickup'))
  EXECUTE FUNCTION public.orders_settle_delivered();

-- ---------- 7. Quien puede repartir segun el modo del negocio ----------
CREATE OR REPLACE FUNCTION public.orders_enforce_delivery_mode() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  mode text;
BEGIN
  SELECT delivery_mode INTO mode FROM public.businesses WHERE id = NEW.business_id;
  IF NEW.driver_type = 'business' AND mode = 'independent' THEN
    RAISE EXCEPTION 'Este negocio solo reparte con repartidores independientes';
  END IF;
  IF NEW.driver_type = 'independent' AND mode = 'own' THEN
    RAISE EXCEPTION 'Este negocio solo reparte con sus propios repartidores';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_enforce_delivery_mode() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS orders_enforce_delivery_mode ON public.orders;
DROP TRIGGER IF EXISTS orders_mode_guard ON public.orders;
-- Despues de orders_guard_update (orden alfabetico), que es quien fija driver_type al asignar el dueno.
CREATE TRIGGER orders_mode_guard BEFORE UPDATE OF driver_id ON public.orders
  FOR EACH ROW WHEN (NEW.business_id IS NOT NULL AND NEW.driver_id IS NOT NULL
                     AND NEW.driver_id IS DISTINCT FROM OLD.driver_id)
  EXECUTE FUNCTION public.orders_enforce_delivery_mode();

-- Las asignaciones automaticas siguen al modo de reparto: sin propios no se asigna a propios y sin
-- independientes no se ofrece a independientes (si no, el pedido fallaria al asignarse).
CREATE OR REPLACE FUNCTION public.businesses_normalize_auto_assign() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF NEW.delivery_mode = 'independent' THEN
    NEW."autoAssignDrivers" := false;
  ELSIF NEW.delivery_mode = 'own' THEN
    NEW."autoAssignIndependents" := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS businesses_normalize_auto_assign ON public.businesses;
CREATE TRIGGER businesses_normalize_auto_assign BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_normalize_auto_assign();
UPDATE public.businesses SET delivery_mode = delivery_mode;

-- Un negocio de repartidores propios no ofrece sus pedidos a independientes.
CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.driver_fee, o.expires_at, b.name AS business_name,
         b.delivery_mode INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND OR ord.delivery_mode = 'own' THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Tu parte $' || to_char(ord.driver_fee, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $$;
REVOKE ALL ON FUNCTION public.offer_to_independents(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- 8. Ofertas del repartidor: ahora incluyen su parte ----------
DROP FUNCTION IF EXISTS public.driver_offers(uuid);
CREATE FUNCTION public.driver_offers(p_order_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  business_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  subtotal numeric,
  delivery_cost numeric,
  total numeric,
  business_name text,
  business_address text,
  business_phone text,
  business_logo_url text,
  business_location jsonb,
  delivery_distance_km numeric,
  offer_expires_at timestamptz,
  items jsonb,
  kind text,
  errand_type text,
  errand_description text,
  errand_payment text,
  my_counteroffer numeric,
  min_vehicle text,
  driver_fee numeric,
  free_shipping boolean
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT o.id, o.business_id, o.created_at, o.updated_at, o.subtotal, o.delivery_cost, o.total,
         coalesce(b.name, 'Mandado'), coalesce(b.address, ''), coalesce(b.phone, ''), b."logoUrl", b.location,
         CASE WHEN o.kind = 'errand'
           THEN public.geo_distance_km(o.pickup_location, o.delivery_location)
           ELSE public.geo_distance_km(b.location, o.delivery_location) END,
         f.expires_at,
         coalesce((
           SELECT jsonb_agg(jsonb_build_object(
             'id', oi.id,
             'order_id', oi.order_id,
             'product_id', oi.product_id,
             'product_name', coalesce(oi.product_name, p.name),
             'quantity', oi.quantity,
             'price_at_order', oi.price_at_order,
             'selected_modifiers', oi.selected_modifiers
           ) ORDER BY oi.created_at)
           FROM public.order_items oi
           LEFT JOIN public.products p ON p.id = oi.product_id
           WHERE oi.order_id = o.id
         ), '[]'::jsonb),
         o.kind, o.errand_type, o.errand_description, o.errand_payment,
         (SELECT c.amount FROM public.order_counteroffers c
           WHERE c.order_id = o.id AND c.driver_id = auth.uid() AND c.status = 'pending' AND c.expires_at > now()),
         o.min_vehicle,
         o.driver_fee, o.free_shipping
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  JOIN public.order_offers f ON f.order_id = o.id AND f.driver_id = auth.uid()
  WHERE public.is_driver()
    AND o.status = 'accepted' AND o.driver_id IS NULL
    AND f.expires_at > now()
    AND public.driver_vehicle_ok(auth.uid(), o.min_vehicle)
    AND (p_order_id IS NULL OR o.id = p_order_id)
  ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.driver_offers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_offers(uuid) TO authenticated;

-- ---------- 9. Administracion ----------
CREATE OR REPLACE FUNCTION public.app_admin_ledger(p_business uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
  RETURNS TABLE (id uuid, order_id uuid, kind text, amount numeric, balance_after numeric, note text, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT l.id, l.order_id, l.kind::text, l.amount::numeric, l.balance_after::numeric, l.note::text, l.created_at
  FROM public.business_ledger l WHERE l.business_id = p_business
  ORDER BY l.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_ledger(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_ledger(uuid, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.app_admin_set_free_shipping_sponsor(p_business uuid, p_sponsor text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_sponsor NOT IN ('business', 'coco') THEN
    RAISE EXCEPTION 'Patrocinador no válido';
  END IF;
  PERFORM set_config('coco.business_admin', 'on', true);
  UPDATE public.businesses SET free_shipping_sponsor = p_sponsor WHERE id = p_business;
  PERFORM set_config('coco.business_admin', 'off', true);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  PERFORM public.admin_log('free_shipping_sponsor', 'business', p_business::text, jsonb_build_object('sponsor', p_sponsor));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_free_shipping_sponsor(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_free_shipping_sponsor(uuid, text) TO authenticated;

-- Ajuste manual de saldo (+ cargo / - abono) con motivo.
CREATE OR REPLACE FUNCTION public.app_admin_adjust_balance(p_business uuid, p_amount numeric, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF p_amount IS NULL OR p_amount = 0 OR p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Indica el monto y el motivo';
  END IF;
  PERFORM public.ledger_add(p_business, NULL, 'adjustment', p_amount, p_note);
  PERFORM public.admin_log('balance_adjust', 'business', p_business::text, jsonb_build_object('amount', p_amount, 'note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_adjust_balance(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_adjust_balance(uuid, numeric, text) TO authenticated;
