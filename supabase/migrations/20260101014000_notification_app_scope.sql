-- Cada app ve solo lo suyo: los avisos de la bandeja y los push quedan marcados con la app destino.
-- La cuenta es compartida (correo, nombre, teléfono), el historial no. app NULL = se ve en todas
-- (avisos de la cuenta, del administrador y dispositivos con una versión anterior de la app).
ALTER TABLE public.user_notifications ADD COLUMN IF NOT EXISTS app text
  CONSTRAINT user_notifications_app_check CHECK (app IN ('client', 'business', 'driver', 'admin'));
ALTER TABLE public.push_tokens ADD COLUMN IF NOT EXISTS app text
  CONSTRAINT push_tokens_app_check CHECK (app IN ('client', 'business', 'driver', 'admin'));

-- A qué app pertenece un aviso para un destinatario: por su tipo y, si el tipo lo reciben varios
-- roles, por la relación del destinatario con el pedido.
CREATE OR REPLACE FUNCTION public.notification_app(p_user uuid, p_data jsonb) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t text := p_data ->> 'type';
  ord record;
  owns boolean;
BEGIN
  IF t IN ('order_offer', 'order_assigned', 'order_unassigned', 'counteroffer_rejected', 'cash_confirmed',
           'link_updated', 'driver_invitation', 'settlement_reviewed') THEN
    RETURN 'driver';
  ELSIF t IN ('new_order', 'order_reminder', 'no_driver', 'order_cancelled', 'order_expired', 'deposit_reported',
              'service_report', 'client_report', 'refund_pending', 'reschedule_accepted', 'cash_handed',
              'business_status', 'business_warning', 'strike_warning', 'driver_accepted', 'driver_left',
              'staff_left', 'staff_removed', 'staff_invitation', 'staff_joined', 'staff_status') THEN
    RETURN 'business';
  ELSIF t IN ('order_confirmed', 'order_cancelled_by_business', 'order_expired_client', 'errand_expired',
              'errand_counteroffer', 'deposit_received', 'refund_done', 'reschedule_proposed', 'order_rescheduled',
              'report_resolved', 'client_warning') THEN
    RETURN 'client';
  ELSIF t IN ('admin_approval', 'admin_receipt', 'admin_report', 'admin_access') THEN
    RETURN 'admin';
  ELSIF t = 'account_status' AND p_data ? 'approved' THEN
    RETURN 'driver';
  ELSIF t = 'billing' THEN
    owns := EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = p_user);
    IF NOT owns THEN
      RETURN 'driver';
    END IF;
    RETURN CASE WHEN public.account_has_role(p_user, 'driver') THEN NULL ELSE 'business' END;
  END IF;

  IF p_data ->> 'orderId' IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT client_id, driver_id, business_id INTO ord FROM public.orders WHERE id = (p_data ->> 'orderId')::uuid;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF ord.client_id = p_user THEN
    RETURN 'client';
  ELSIF ord.driver_id = p_user THEN
    RETURN 'driver';
  ELSIF EXISTS (SELECT 1 FROM public.businesses WHERE id = ord.business_id AND "ownerId" = p_user)
     OR EXISTS (SELECT 1 FROM public.business_staff WHERE business_id = ord.business_id AND user_id = p_user) THEN
    RETURN 'business';
  END IF;
  RETURN 'driver'; -- repartidor que ya no tiene el pedido (se lo quitaron o se canceló)
END $$;
REVOKE ALL ON FUNCTION public.notification_app(uuid, jsonb) FROM PUBLIC, anon, authenticated;

UPDATE public.user_notifications SET app = public.notification_app(user_id, data) WHERE app IS NULL;

CREATE OR REPLACE FUNCTION public.send_push(
  p_user_ids uuid[], p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
  recipients uuid[];
  target record;
BEGIN
  SELECT coalesce(array_agg(u.id), ARRAY[]::uuid[]) INTO recipients
  FROM public.users u
  WHERE u.id = ANY (p_user_ids)
    AND coalesce((u.notification_prefs ->> (p_data ->> 'type'))::boolean, true);
  IF cardinality(recipients) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.user_notifications (user_id, type, title, body, data, app)
  SELECT r, p_data ->> 'type', p_title, p_body, coalesce(p_data, '{}'::jsonb), public.notification_app(r, p_data)
  FROM unnest(recipients) AS r;

  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';
  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Push no configurado: faltan push_function_url / push_function_secret en Vault';
    RETURN;
  END IF;

  -- Un envío por app destino: la función solo usa los dispositivos de esa app.
  FOR target IN
    SELECT public.notification_app(r, p_data) AS app, array_agg(r) AS ids
    FROM unnest(recipients) AS r GROUP BY 1
  LOOP
    PERFORM net.http_post(
      url := fn_url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
      body := jsonb_build_object(
        'user_ids', to_jsonb(target.ids), 'title', p_title, 'body', p_body, 'data', p_data, 'app', target.app
      )
    );
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'send_push fallo: %', SQLERRM;
END $$;

-- El teléfono dice de qué app es su token.
DROP FUNCTION IF EXISTS public.register_push_token(text, text);
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text, p_app text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$' THEN
    RAISE EXCEPTION 'Token de notificaciones no válido';
  END IF;
  INSERT INTO public.push_tokens (token, user_id, platform, app)
  VALUES (p_token, auth.uid(), p_platform, p_app)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
        app = coalesce(EXCLUDED.app, push_tokens.app), updated_at = now();

  DELETE FROM public.push_tokens
  WHERE user_id = auth.uid()
    AND token NOT IN (
      SELECT token FROM public.push_tokens WHERE user_id = auth.uid() ORDER BY updated_at DESC LIMIT 10
    );
END $$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
