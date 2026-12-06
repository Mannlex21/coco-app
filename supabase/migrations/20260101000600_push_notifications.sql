-- Notificaciones push (Expo Push -> FCM/APNs).
-- Flujo: trigger/cron en la base -> send_push() -> Edge Function `send-push` -> API de Expo.
-- La base decide cuando avisar (igual que el vencimiento de pedidos), asi funciona
-- aunque el negocio tenga la app cerrada.
--
-- Despues de aplicar esta migracion hay que guardar en Vault la URL y el secreto de la
-- funcion (ver supabase/functions/send-push/README.md). Sin ellos send_push() no envia.

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ---------- Tokens de dispositivo ----------
CREATE TABLE IF NOT EXISTS public.push_tokens (
  token       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  platform    text NOT NULL CHECK (platform IN ('android', 'ios')),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON public.push_tokens (user_id);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

-- Solo se leen/borran los propios. Escribir pasa por register_push_token().
DROP POLICY IF EXISTS push_tokens_select_own ON public.push_tokens;
CREATE POLICY push_tokens_select_own ON public.push_tokens
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS push_tokens_delete_own ON public.push_tokens;
CREATE POLICY push_tokens_delete_own ON public.push_tokens
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Un telefono puede cambiar de cuenta: el token pasa al usuario que inicia sesion.
-- Por eso el upsert no puede ser un INSERT directo (la fila vieja es de otro usuario).
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;
  INSERT INTO public.push_tokens (token, user_id, platform)
  VALUES (p_token, auth.uid(), p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now();
END $$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;

-- ---------- Envio ----------
-- Llama a la Edge Function de forma asincrona (pg_net). Nunca debe romper la
-- operacion que la dispara: si falta configuracion o falla, solo avisa.
CREATE OR REPLACE FUNCTION public.send_push(
  p_user_ids uuid[], p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
BEGIN
  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';

  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Push no configurado: faltan push_function_url / push_function_secret en Vault';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := jsonb_build_object(
      'user_ids', to_jsonb(p_user_ids), 'title', p_title, 'body', p_body, 'data', p_data
    )
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'send_push fallo: %', SQLERRM;
END $$;

REVOKE ALL ON FUNCTION public.send_push(uuid[], text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ---------- Avisos por cambios en pedidos ----------
-- Pedido nuevo; cancelado por el cliente; vencido por falta de respuesta (system).
CREATE OR REPLACE FUNCTION public.orders_push_notify() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  owner_id uuid;
BEGIN
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = NEW.business_id;
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Nuevo pedido',
        coalesce(NEW.client_name, 'Un cliente') || ' · $' || to_char(NEW.total, 'FM999999990.00'),
        jsonb_build_object('type', 'new_order', 'orderId', NEW.id)
      );
    END IF;
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF NEW.cancelled_by = 'client' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido cancelado',
        coalesce(NEW.client_name, 'El cliente') || ' canceló su pedido',
        jsonb_build_object('type', 'order_cancelled', 'orderId', NEW.id)
      );
    ELSIF NEW.cancelled_by = 'system' THEN
      PERFORM public.send_push(
        ARRAY[owner_id],
        'Pedido vencido',
        'No respondiste a tiempo y el pedido se canceló',
        jsonb_build_object('type', 'order_expired', 'orderId', NEW.id)
      );
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.orders_push_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_push_insert ON public.orders;
CREATE TRIGGER orders_push_insert AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_push_notify();

DROP TRIGGER IF EXISTS orders_push_update ON public.orders;
CREATE TRIGGER orders_push_update AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_push_notify();

-- ---------- Recordatorio antes de vencer ----------
-- Unico lugar donde se define cuanto antes de vencer se recuerda.
CREATE OR REPLACE FUNCTION public.order_reminder_lead() RETURNS interval
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT interval '5 minutes' $$;

-- Evita repetir el recordatorio de un pedido. Sin politicas: solo lo usa la base.
CREATE TABLE IF NOT EXISTS public.order_push_reminders (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  sent_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.order_push_reminders ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.remind_expiring_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT o.id, o.expires_at, b."ownerId" AS owner_id
    FROM public.orders o
    JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'pending'
      AND o.expires_at > now()
      AND o.expires_at - now() <= public.order_reminder_lead()
      AND NOT EXISTS (SELECT 1 FROM public.order_push_reminders p WHERE p.order_id = o.id)
  LOOP
    INSERT INTO public.order_push_reminders (order_id) VALUES (r.id) ON CONFLICT DO NOTHING;
    PERFORM public.send_push(
      ARRAY[r.owner_id],
      'Pedido por vencer',
      'Quedan ' || greatest(1, ceil(extract(epoch FROM (r.expires_at - now())) / 60)::int)
        || ' min para aceptarlo',
      jsonb_build_object('type', 'order_reminder', 'orderId', r.id)
    );
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.remind_expiring_orders() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('remind-expiring-orders', '* * * * *', $$SELECT public.remind_expiring_orders()$$);
