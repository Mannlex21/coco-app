-- Los avisos para la app de negocios dicen de qué negocio son (quien tiene varios no lo sabía).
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
  biz text;
  biz_title text;
BEGIN
  SELECT coalesce(array_agg(u.id), ARRAY[]::uuid[]) INTO recipients
  FROM public.users u
  WHERE u.id = ANY (p_user_ids)
    AND coalesce((u.notification_prefs ->> (p_data ->> 'type'))::boolean, true);
  IF cardinality(recipients) = 0 THEN
    RETURN;
  END IF;

  SELECT b.name INTO biz FROM public.businesses b
  WHERE b.id::text = coalesce(p_data ->> 'businessId',
    (SELECT o.business_id::text FROM public.orders o WHERE o.id::text = p_data ->> 'orderId'));
  biz_title := p_title || coalesce(' · ' || biz, '');

  INSERT INTO public.user_notifications (user_id, type, title, body, data, app)
  SELECT r, p_data ->> 'type', CASE WHEN a = 'business' THEN biz_title ELSE p_title END, p_body,
    coalesce(p_data, '{}'::jsonb), a
  FROM unnest(recipients) AS r, LATERAL (SELECT public.notification_app(r, p_data) AS a) x;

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
        'user_ids', to_jsonb(target.ids), 'title', CASE WHEN target.app = 'business' THEN biz_title ELSE p_title END, 'body', p_body, 'data', p_data, 'app', target.app
      )
    );
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'send_push fallo: %', SQLERRM;
END $$;
