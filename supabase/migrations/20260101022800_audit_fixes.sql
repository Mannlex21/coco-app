-- Arreglos de la auditoría del 29-Dic-2026.

-- 1. Días y meses con la hora de Nayarit, donde opera Coco (antes, la del centro: una hora más).
--    Solo cambia la zona dentro de cada función; lo que ya usa la zona del negocio no se toca.
DO $do$
DECLARE
  f record;
  n int := 0;
BEGIN
  FOR f IN
    SELECT p.oid, p.proname, pg_get_functiondef(p.oid) AS def FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
      'admin_service_revenue', 'app_admin_create_promotion', 'app_admin_dashboard', 'app_admin_revenue',
      'billing_weekly_cut', 'driver_stats', 'fee_add_strike', 'fee_free_used', 'fee_offers', 'ledger_free'])
  LOOP
    IF position('America/Mexico_City' IN f.def) = 0 THEN
      RAISE EXCEPTION 'La función % ya no usa la zona esperada', f.proname;
    END IF;
    EXECUTE replace(f.def, 'America/Mexico_City', 'America/Mazatlan');
    n := n + 1;
  END LOOP;
  IF n <> 10 THEN
    RAISE EXCEPTION 'Se esperaban 10 funciones y hay %', n;
  END IF;
END $do$;

-- 2. Los artículos se guardan una sola vez: a un pedido que ya los tiene no se le agregan más.
--    STABLE a propósito: no ve los renglones del mismo INSERT, así el pedido entra completo.
CREATE FUNCTION public.order_has_items(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = p_order) $$;
REVOKE ALL ON FUNCTION public.order_has_items(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_has_items(uuid) TO authenticated;

DROP POLICY order_items_insert ON public.order_items;
CREATE POLICY order_items_insert ON public.order_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id AND o.client_id = auth.uid()
      AND o.kind = 'business' AND o.fulfillment <> 'service' AND o.status = 'pending'
      AND NOT public.order_has_items(o.id)
  ));

-- 3. Límites de códigos. La IP sale de cf-connecting-ip (la pone Cloudflare): el primer valor de
--    x-forwarded-for lo escribe quien llama. El tope global sube para que unos pocos no bloqueen a todos.
CREATE OR REPLACE FUNCTION public.kitchen_screen_new() RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  -- 32 símbolos sin 0/O ni 1/I; los primeros bytes de un uuid v4 son aleatorios y 256 es múltiplo de 32.
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  token text := gen_random_uuid()::text || gen_random_uuid()::text;
  headers json := nullif(current_setting('request.headers', true), '')::json;
  who text := coalesce(headers ->> 'cf-connecting-ip', split_part(coalesce(headers ->> 'x-forwarded-for', ''), ',', 1));
  bytes bytea;
  new_code text;
  expires timestamptz := now() + interval '5 minutes';
BEGIN
  DELETE FROM public.kitchen_screens WHERE business_id IS NULL AND code_expires_at < now();
  IF (SELECT count(*) >= 5000 OR count(*) FILTER (WHERE ip = who) >= 10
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

CREATE OR REPLACE FUNCTION public.staff_invite_claim(p_code text, p_ip text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  inv public.staff_invites;
BEGIN
  DELETE FROM public.staff_invite_fails WHERE at < now() - interval '10 minutes';
  IF (SELECT count(*) >= 1000 OR count(*) FILTER (WHERE ip = coalesce(p_ip, '')) >= 8 FROM public.staff_invite_fails) THEN
    RAISE EXCEPTION 'Demasiados intentos. Espera unos minutos.';
  END IF;
  UPDATE public.staff_invites SET claimed_at = now()
  WHERE code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    AND claimed_at IS NULL AND expires_at > now()
  RETURNING * INTO inv;
  IF inv.code IS NULL THEN
    INSERT INTO public.staff_invite_fails (ip) VALUES (coalesce(p_ip, ''));
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('code', inv.code, 'name', inv.name, 'user_id', inv.user_id);
END $$;

-- 4. Devolución parcial de un pago de adeudo: vuelve a deberse lo devuelto.
ALTER TABLE public.gateway_payments ADD COLUMN refunded_amount numeric NOT NULL DEFAULT 0;

DROP FUNCTION public.billing_gateway_payment(text, uuid, uuid, numeric, boolean);
CREATE FUNCTION public.billing_gateway_payment(
  p_payment_id text, p_business uuid, p_driver uuid, p_amount numeric, p_reversed boolean DEFAULT false,
  p_refunded numeric DEFAULT 0
) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r public.gateway_payments;
  delta numeric := 0;
  added boolean := false;
BEGIN
  IF p_reversed THEN
    UPDATE public.gateway_payments SET reversed_at = now()
    WHERE payment_id = p_payment_id AND reversed_at IS NULL
    RETURNING * INTO r;
    IF NOT FOUND THEN
      RETURN false;
    END IF;
    delta := r.amount - r.refunded_amount;
  ELSE
    IF (p_business IS NULL) = (p_driver IS NULL) THEN
      RAISE EXCEPTION 'Cuenta no encontrada';
    END IF;
    INSERT INTO public.gateway_payments (payment_id, business_id, driver_id, amount)
    VALUES (p_payment_id, p_business, p_driver, p_amount)
    ON CONFLICT (payment_id) DO NOTHING;
    added := FOUND;
    IF added THEN
      IF p_business IS NOT NULL THEN
        PERFORM public.admin_register_business_payment(p_business, p_amount);
      ELSE
        INSERT INTO public.driver_ledger (driver_id, kind, amount, note)
        VALUES (p_driver, 'payment', -p_amount, 'Pago con Mercado Pago');
      END IF;
      PERFORM public.send_push(
        ARRAY[coalesce((SELECT b."ownerId" FROM public.businesses b WHERE b.id = p_business), p_driver)],
        'Pago recibido',
        'Registramos tu pago de $' || to_char(p_amount, 'FM999999990.00') || '.',
        jsonb_build_object('type', 'billing'));
    END IF;
    -- El aviso trae el total devuelto hasta ahora: solo se anota lo nuevo.
    SELECT * INTO r FROM public.gateway_payments WHERE payment_id = p_payment_id AND reversed_at IS NULL FOR UPDATE;
    IF FOUND AND least(p_refunded, r.amount) > r.refunded_amount THEN
      delta := least(p_refunded, r.amount) - r.refunded_amount;
      UPDATE public.gateway_payments SET refunded_amount = r.refunded_amount + delta WHERE payment_id = p_payment_id;
    END IF;
  END IF;

  IF delta > 0 THEN
    IF r.business_id IS NOT NULL THEN
      PERFORM public.ledger_add(r.business_id, NULL, 'adjustment', delta, 'Pago devuelto por Mercado Pago');
    ELSIF r.driver_id IS NOT NULL THEN
      INSERT INTO public.driver_ledger (driver_id, kind, amount, note)
      VALUES (r.driver_id, 'adjustment', delta, 'Pago devuelto por Mercado Pago');
    END IF;
  END IF;
  RETURN added OR p_reversed OR delta > 0;
END $$;
REVOKE ALL ON FUNCTION public.billing_gateway_payment(text, uuid, uuid, numeric, boolean, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_gateway_payment(text, uuid, uuid, numeric, boolean, numeric) TO service_role;

NOTIFY pgrst, 'reload schema';
