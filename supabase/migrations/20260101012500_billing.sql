-- Monetizacion, etapa 2: cobranza. Corte los lunes, plazo para pagar por SPEI con comprobante,
-- aprobacion del admin y bloqueo mientras haya un corte vencido (se levanta solo al pagar).
-- Todo cobro ocurre fuera de la app.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('billing_min_amount', 50, 'Adeudo mínimo (MXN) para generar un corte; menos se acumula'),
  ('billing_due_days',   7,  'Días para pagar un corte')
ON CONFLICT (key) DO NOTHING;

-- Cuenta de Coco donde se deposita.
ALTER TABLE public.fee_config
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS account_holder text,
  ADD COLUMN IF NOT EXISTS clabe text CHECK (clabe IS NULL OR clabe ~ '^[0-9]{18}$');

-- Saldo de cada repartidor (+ debe, - a favor). El del negocio sigue en businesses."weeklyDebt".
CREATE TABLE IF NOT EXISTS public.driver_ledger (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  order_id   uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  kind       text NOT NULL CHECK (kind IN ('platform_fee', 'payment', 'charge', 'adjustment')),
  amount     numeric(10,2) NOT NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_ledger_driver_idx ON public.driver_ledger (driver_id, created_at DESC);
ALTER TABLE public.driver_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS driver_ledger_select ON public.driver_ledger;
CREATE POLICY driver_ledger_select ON public.driver_ledger FOR SELECT TO authenticated
  USING (driver_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.fee_statements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid REFERENCES public.users(id) ON DELETE CASCADE,
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  due_at      timestamptz NOT NULL,
  settled_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((business_id IS NULL) <> (driver_id IS NULL))
);
-- Un solo corte abierto por cuenta: lo nuevo entra al siguiente.
CREATE UNIQUE INDEX IF NOT EXISTS fee_statements_open_business ON public.fee_statements (business_id) WHERE settled_at IS NULL AND business_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fee_statements_open_driver ON public.fee_statements (driver_id) WHERE settled_at IS NULL AND driver_id IS NOT NULL;
ALTER TABLE public.fee_statements ENABLE ROW LEVEL SECURITY; -- solo por funciones

CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid REFERENCES public.users(id) ON DELETE CASCADE,
  amount      numeric(10,2) NOT NULL CHECK (amount > 0 AND amount <= 100000),
  image_path  text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK ((business_id IS NULL) <> (driver_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_receipts_one_pending_business ON public.payment_receipts (business_id) WHERE status = 'pending' AND business_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payment_receipts_one_pending_driver ON public.payment_receipts (driver_id) WHERE status = 'pending' AND driver_id IS NOT NULL;
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY; -- solo por funciones

CREATE OR REPLACE FUNCTION public.billing_balance(p_business uuid, p_driver uuid) RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN p_business IS NOT NULL
    THEN coalesce((SELECT b."weeklyDebt" FROM public.businesses b WHERE b.id = p_business), 0)
    ELSE coalesce((SELECT sum(l.amount) FROM public.driver_ledger l WHERE l.driver_id = p_driver), 0)
  END
$$;
REVOKE ALL ON FUNCTION public.billing_balance(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Bloqueado = tiene un corte vencido sin pagar.
CREATE OR REPLACE FUNCTION public.billing_blocked(p_business uuid, p_driver uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.fee_statements s
    WHERE s.settled_at IS NULL AND s.due_at < now()
      AND (s.business_id = p_business OR s.driver_id = p_driver)
  )
$$;
REVOKE ALL ON FUNCTION public.billing_blocked(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Un corte queda pagado cuando los abonos posteriores lo cubren o ya no se debe nada.
CREATE OR REPLACE FUNCTION public.billing_settle(p_business uuid, p_driver uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.fee_statements s SET settled_at = now()
  WHERE s.settled_at IS NULL
    AND (s.business_id = p_business OR s.driver_id = p_driver)
    AND (
      public.billing_balance(p_business, p_driver) <= 0
      OR s.amount <= CASE WHEN p_business IS NOT NULL
        THEN coalesce((SELECT -sum(l.amount) FROM public.business_ledger l
                       WHERE l.business_id = p_business AND l.amount < 0 AND l.created_at >= s.created_at), 0)
        ELSE coalesce((SELECT -sum(l.amount) FROM public.driver_ledger l
                       WHERE l.driver_id = p_driver AND l.amount < 0 AND l.created_at >= s.created_at), 0)
      END
    );
END $$;
REVOKE ALL ON FUNCTION public.billing_settle(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Cualquier abono (comprobante aprobado, pago o ajuste del admin) revisa el corte.
CREATE OR REPLACE FUNCTION public.ledger_settle_trigger() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.amount < 0 THEN
    IF TG_TABLE_NAME = 'business_ledger' THEN
      PERFORM public.billing_settle((to_jsonb(NEW) ->> 'business_id')::uuid, NULL);
    ELSE
      PERFORM public.billing_settle(NULL, (to_jsonb(NEW) ->> 'driver_id')::uuid);
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS business_ledger_settle ON public.business_ledger;
CREATE TRIGGER business_ledger_settle AFTER INSERT ON public.business_ledger
  FOR EACH ROW EXECUTE FUNCTION public.ledger_settle_trigger();
DROP TRIGGER IF EXISTS driver_ledger_settle ON public.driver_ledger;
CREATE TRIGGER driver_ledger_settle AFTER INSERT ON public.driver_ledger
  FOR EACH ROW EXECUTE FUNCTION public.ledger_settle_trigger();

-- ---------- Corte semanal (lunes) ----------
CREATE OR REPLACE FUNCTION public.billing_weekly_cut() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
  due timestamptz := now() + make_interval(days => public.platform_setting('billing_due_days')::int);
  n integer := 0;
BEGIN
  FOR r IN
    SELECT b.id AS business_id, NULL::uuid AS driver_id, b."ownerId" AS user_id, b."weeklyDebt" AS amount
    FROM public.businesses b
    WHERE b."weeklyDebt" >= public.platform_setting('billing_min_amount') AND b."weeklyDebt" > 0
    UNION ALL
    SELECT NULL, l.driver_id, l.driver_id, sum(l.amount)
    FROM public.driver_ledger l GROUP BY l.driver_id
    HAVING sum(l.amount) >= public.platform_setting('billing_min_amount') AND sum(l.amount) > 0
  LOOP
    INSERT INTO public.fee_statements (business_id, driver_id, amount, due_at)
    VALUES (r.business_id, r.driver_id, r.amount, due)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN
      n := n + 1;
      PERFORM public.send_push(ARRAY[r.user_id], 'Tu corte con Coco',
        'Debes $' || to_char(r.amount, 'FM999999990.00') || '. Paga antes del '
          || to_char(due AT TIME ZONE 'America/Mexico_City', 'DD/MM') || ' y sube tu comprobante.',
        jsonb_build_object('type', 'billing'));
    END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.billing_weekly_cut() FROM PUBLIC, anon, authenticated;

-- Diario: recuerda el vencimiento y desconecta a los repartidores bloqueados.
CREATE OR REPLACE FUNCTION public.billing_daily() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT coalesce(b."ownerId", s.driver_id) AS user_id, s.amount, s.due_at
    FROM public.fee_statements s LEFT JOIN public.businesses b ON b.id = s.business_id
    WHERE s.settled_at IS NULL AND s.due_at > now() - interval '1 day' AND s.due_at < now() + interval '2 days'
  LOOP
    PERFORM public.send_push(ARRAY[r.user_id],
      CASE WHEN r.due_at < now() THEN 'Tu cuenta quedó pausada' ELSE 'Tu corte está por vencer' END,
      CASE WHEN r.due_at < now() THEN 'No se recibió tu pago a Coco. Sube tu comprobante para reactivarte.'
        ELSE 'Paga $' || to_char(r.amount, 'FM999999990.00') || ' y sube tu comprobante para no quedar pausado.' END,
      jsonb_build_object('type', 'billing'));
  END LOOP;
  UPDATE public.driver_availability a SET is_online = false, updated_at = now()
  WHERE a.is_online AND public.billing_blocked(NULL, a.driver_id);
END $$;
REVOKE ALL ON FUNCTION public.billing_daily() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('billing-weekly-cut', '0 14 * * 1', 'select public.billing_weekly_cut()');
SELECT cron.schedule('billing-daily', '5 14 * * *', 'select public.billing_daily()');

-- ---------- Bloqueo ----------
-- Negocio bloqueado: no aparece a los clientes ni recibe pedidos nuevos; termina los que ya tiene.
CREATE OR REPLACE FUNCTION public.orders_billing_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.business_id IS NOT NULL AND public.billing_blocked(NEW.business_id, NULL) THEN
    RAISE EXCEPTION 'Este negocio no puede recibir pedidos por ahora';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_billing_guard ON public.orders;
CREATE TRIGGER orders_billing_guard BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_billing_guard();

CREATE OR REPLACE FUNCTION public.driver_billing_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_online AND (TG_OP = 'INSERT' OR NOT OLD.is_online) AND public.billing_blocked(NULL, NEW.driver_id) THEN
    RAISE EXCEPTION 'Tienes un pago a Coco vencido. Súbelo en Perfil → Mi cuenta con Coco para ponerte En línea';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS driver_billing_guard ON public.driver_availability;
CREATE TRIGGER driver_billing_guard BEFORE INSERT OR UPDATE ON public.driver_availability
  FOR EACH ROW EXECUTE FUNCTION public.driver_billing_guard();

-- Directorio: sin negocios bloqueados y, entre los abiertos, primero los que mas completan pedidos aqui.
CREATE OR REPLACE FUNCTION public.client_directory() RETURNS SETOF public.businesses
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT b.* FROM public.businesses b
  WHERE b.status = 'active'
    AND NOT public.billing_blocked(b.id, NULL)
    AND (public.is_admin() OR public.business_serves(b.id, public.user_scope_key(auth.uid())))
    AND b.id IN (SELECT public.business_ids_with_catalog())
  ORDER BY b."isOpen" DESC,
    (SELECT count(*) FROM public.orders o
     WHERE o.business_id = b.id AND o.status = 'delivered' AND o.created_at > now() - interval '30 days') DESC,
    b.name
$$;
CREATE INDEX IF NOT EXISTS orders_business_delivered_idx ON public.orders (business_id, created_at) WHERE status = 'delivered';

-- ---------- Comprobantes ----------
-- Carpeta privada para los pagos a Coco: merchants|drivers/<id>/fees/<uuid>/<archivo>.
CREATE OR REPLACE FUNCTION public.private_media_kind(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'deposits' THEN 'deposit'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'refunds' THEN 'refund'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'reports' THEN 'report'
    WHEN split_part(p_name, '/', 1) IN ('merchants', 'drivers') AND split_part(p_name, '/', 3) = 'fees' THEN 'fee'
  END
  WHERE split_part(p_name, '/', 4) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(p_name, '/', 5) <> ''
$$;

CREATE OR REPLACE FUNCTION public.can_read_private_media(p_name text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  k text := public.private_media_kind(p_name);
  ord record;
BEGIN
  IF auth.uid() IS NULL OR k IS NULL THEN
    RETURN false;
  END IF;
  IF public.is_admin() THEN
    RETURN true;
  END IF;
  IF k = 'fee' THEN
    RETURN split_part(p_name, '/', 2) = auth.uid()::text
      OR EXISTS (SELECT 1 FROM public.businesses b
                 WHERE b.id::text = split_part(p_name, '/', 2) AND b."ownerId" = auth.uid());
  END IF;
  SELECT client_id, business_id INTO ord FROM public.orders WHERE id = split_part(p_name, '/', 4)::uuid;
  IF NOT FOUND THEN
    -- Archivo recien subido cuyo pedido no existe: solo su dueño.
    RETURN public.can_write_media(p_name);
  END IF;
  IF k = 'deposit' THEN
    RETURN split_part(p_name, '/', 2) = ord.client_id::text
       AND (ord.client_id = auth.uid() OR public.is_business_member(ord.business_id));
  END IF;
  IF split_part(p_name, '/', 2) <> ord.business_id::text THEN
    RETURN false;
  END IF;
  IF k = 'refund' THEN
    RETURN ord.client_id = auth.uid() OR public.is_business_member(ord.business_id);
  END IF;
  RETURN public.is_business_member(ord.business_id); -- report
END $$;

-- ---------- Funciones de las apps ----------
-- p_business NULL = la cuenta del repartidor que llama.
CREATE OR REPLACE FUNCTION public.billing_summary(p_business uuid DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  drv uuid := CASE WHEN p_business IS NULL THEN auth.uid() END;
  st record;
BEGIN
  IF auth.uid() IS NULL OR (p_business IS NOT NULL AND NOT public.is_business_owner(p_business)) THEN
    RAISE EXCEPTION 'Cuenta no encontrada';
  END IF;
  SELECT amount, due_at INTO st FROM public.fee_statements
  WHERE settled_at IS NULL AND (business_id = p_business OR driver_id = drv);
  RETURN jsonb_build_object(
    'balance', public.billing_balance(p_business, drv),
    'due_amount', st.amount,
    'due_at', st.due_at,
    'blocked', public.billing_blocked(p_business, drv),
    'bank', (SELECT jsonb_build_object('name', bank_name, 'holder', account_holder, 'clabe', clabe) FROM public.fee_config),
    'last_receipt', (SELECT jsonb_build_object('amount', r.amount, 'status', r.status, 'note', r.admin_note, 'created_at', r.created_at)
                     FROM public.payment_receipts r
                     WHERE r.business_id = p_business OR r.driver_id = drv
                     ORDER BY r.created_at DESC LIMIT 1)
  );
END $$;

CREATE OR REPLACE FUNCTION public.submit_payment_receipt(p_amount numeric, p_image_path text, p_business uuid DEFAULT NULL)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  drv uuid := CASE WHEN p_business IS NULL THEN auth.uid() END;
  prefix text := CASE WHEN p_business IS NULL THEN 'drivers/' || auth.uid()::text ELSE 'merchants/' || p_business::text END;
  rid uuid;
BEGIN
  IF auth.uid() IS NULL OR (p_business IS NOT NULL AND NOT public.is_business_owner(p_business)) THEN
    RAISE EXCEPTION 'Cuenta no encontrada';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Escribe el monto que transferiste';
  END IF;
  IF p_image_path IS NULL OR char_length(p_image_path) > 500 OR p_image_path NOT LIKE prefix || '/fees/%' THEN
    RAISE EXCEPTION 'Sube la foto de tu comprobante';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_receipts r
             WHERE r.status = 'pending' AND (r.business_id = p_business OR r.driver_id = drv)) THEN
    RAISE EXCEPTION 'Ya tienes un comprobante en revisión';
  END IF;
  INSERT INTO public.payment_receipts (business_id, driver_id, amount, image_path)
  VALUES (p_business, drv, p_amount, p_image_path) RETURNING id INTO rid;
  RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_payment_receipts()
  RETURNS TABLE (id uuid, name text, is_driver boolean, amount numeric, balance numeric, image_path text, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.id, coalesce(b.name, u.name, u.email)::text, r.driver_id IS NOT NULL, r.amount,
         public.billing_balance(r.business_id, r.driver_id), r.image_path, r.created_at
  FROM public.payment_receipts r
  LEFT JOIN public.businesses b ON b.id = r.business_id
  LEFT JOIN public.users u ON u.id = r.driver_id
  WHERE r.status = 'pending'
  ORDER BY r.created_at
  LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_review_receipt(p_id uuid, p_approve boolean, p_note text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
  owner_id uuid;
BEGIN
  PERFORM public.assert_admin();
  IF NOT p_approve AND char_length(btrim(coalesce(p_note, ''))) < 5 THEN
    RAISE EXCEPTION 'Escribe por qué se rechaza';
  END IF;
  SELECT * INTO r FROM public.payment_receipts WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comprobante no encontrado o ya revisado';
  END IF;
  UPDATE public.payment_receipts
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      admin_note = nullif(left(btrim(coalesce(p_note, '')), 200), ''), reviewed_at = now()
  WHERE id = p_id;
  IF p_approve THEN
    IF r.business_id IS NOT NULL THEN
      PERFORM public.admin_register_business_payment(r.business_id, r.amount);
    ELSE
      INSERT INTO public.driver_ledger (driver_id, kind, amount, note) VALUES (r.driver_id, 'payment', -r.amount, 'Pago registrado');
    END IF;
  END IF;
  SELECT coalesce((SELECT b."ownerId" FROM public.businesses b WHERE b.id = r.business_id), r.driver_id) INTO owner_id;
  PERFORM public.send_push(ARRAY[owner_id],
    CASE WHEN p_approve THEN 'Pago recibido' ELSE 'Comprobante rechazado' END,
    CASE WHEN p_approve THEN 'Registramos tu pago de $' || to_char(r.amount, 'FM999999990.00') || '.'
      ELSE coalesce(btrim(p_note), '') END,
    jsonb_build_object('type', 'billing'));
  PERFORM public.admin_log(CASE WHEN p_approve THEN 'receipt_approved' ELSE 'receipt_rejected' END, 'receipt', p_id::text,
                           jsonb_build_object('amount', r.amount, 'note', p_note));
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_bank() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN (SELECT jsonb_build_object('name', bank_name, 'holder', account_holder, 'clabe', clabe) FROM public.fee_config);
END $$;

CREATE OR REPLACE FUNCTION public.app_admin_set_bank(p_name text, p_holder text, p_clabe text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  IF btrim(coalesce(p_clabe, '')) !~ '^[0-9]{18}$' THEN
    RAISE EXCEPTION 'La CLABE interbancaria tiene 18 dígitos';
  END IF;
  UPDATE public.fee_config SET bank_name = left(btrim(p_name), 60), account_holder = left(btrim(p_holder), 100),
    clabe = btrim(p_clabe) WHERE id;
  PERFORM public.admin_log('bank', 'setting', 'bank', '{}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.billing_summary(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_payment_receipt(numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_payment_receipts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_review_receipt(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_bank() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_admin_set_bank(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_payment_receipt(numeric, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_payment_receipts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_review_receipt(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_bank() TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_set_bank(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
