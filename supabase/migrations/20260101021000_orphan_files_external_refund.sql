-- Auditoría del 26-Dic-2026. Sirve con las apps ya publicadas.

-- ---------- Archivos que ya nadie usa ----------
-- Foto reemplazada o quitada, producto o cuenta borrados, subida cuyo guardado falló. Los borra purge-attachments
-- (borrar la fila de storage.objects no borra el archivo). Se busca en TODAS las columnas de texto de `public`, así una
-- columna nueva queda cubierta sin tocar esto. Dos días de margen: un archivo se sube antes de guardar su fila.
-- shortcut: recorre toda la base cada día; si crece mucho, limitarlo a las columnas que guardan archivos.
CREATE FUNCTION public.orphan_files(p_limit integer DEFAULT 500) RETURNS TABLE(bucket text, path text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  col record;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS used_files (path text) ON COMMIT DROP;
  TRUNCATE pg_temp.used_files;
  FOR col IN
    SELECT c.table_name, c.column_name FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.data_type IN ('text', 'character varying', 'ARRAY', 'json', 'jsonb')
  LOOP
    EXECUTE format(
      'INSERT INTO pg_temp.used_files SELECT m[1] FROM public.%I t, regexp_matches(t.%I::text, %L, ''g'') m',
      col.table_name, col.column_name, '((?:customers|drivers|merchants)/[A-Za-z0-9_./-]+)');
  END LOOP;

  RETURN QUERY
  SELECT o.bucket_id, o.name FROM storage.objects o
  WHERE o.bucket_id IN ('coco-media', 'coco-private')
    -- Solo las carpetas que escriben las apps, y nombres que la búsqueda de arriba reconoce enteros.
    AND o.name ~ '^(customers|drivers|merchants)/[A-Za-z0-9_./-]+$'
    AND greatest(o.created_at, o.updated_at) < now() - interval '2 days'
    AND NOT EXISTS (SELECT 1 FROM pg_temp.used_files u WHERE u.path = o.name)
  ORDER BY o.created_at
  LIMIT p_limit;
END $$;
REVOKE ALL ON FUNCTION public.orphan_files(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orphan_files(integer) TO service_role;

-- La tarea diaria llamaba a la función solo si había adjuntos vencidos: ahora siempre.
CREATE OR REPLACE FUNCTION public.purge_order_attachments() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fn_url text;
  fn_secret text;
BEGIN
  SELECT decrypted_secret INTO fn_url FROM vault.decrypted_secrets WHERE name = 'push_function_url';
  SELECT decrypted_secret INTO fn_secret FROM vault.decrypted_secrets WHERE name = 'push_function_secret';
  IF fn_url IS NULL OR fn_secret IS NULL THEN
    RAISE WARNING 'Sin configuracion para purgar archivos';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := replace(fn_url, 'send-push', 'purge-attachments'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', fn_secret),
    body := '{}'::jsonb
  );
END $$;

-- ---------- Devolución hecha desde Mercado Pago ----------
-- Las devoluciones de Coco pasan por refund_pending. Si un pago pasa de cobrado a devuelto sin eso ni contracargo, se
-- hizo a mano y el saldo del negocio no se movió: se avisa a los administradores.
CREATE FUNCTION public.order_payments_external_refund() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.chargebacks c WHERE c.payment_id = NEW.mp_payment_id) THEN
    PERFORM public.notify_admins('admin_report', 'Devolución fuera de la app',
      'Se devolvieron $' || to_char(NEW.amount, 'FM999999990.00') || ' del pedido #' || upper(left(NEW.order_id::text, 6))
        || coalesce(' de ' || (SELECT b.name FROM public.orders o JOIN public.businesses b ON b.id = o.business_id
                               WHERE o.id = NEW.order_id), '')
        || '. Si ya se entregó, ajusta el saldo del negocio.');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER order_payments_external_refund AFTER UPDATE OF status ON public.order_payments
  FOR EACH ROW WHEN (OLD.status = 'approved' AND NEW.status = 'refunded')
  EXECUTE FUNCTION public.order_payments_external_refund();
