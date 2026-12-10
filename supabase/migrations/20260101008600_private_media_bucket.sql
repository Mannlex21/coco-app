-- Comprobantes y evidencias pasan a un bucket PRIVADO (coco-private).
-- Antes quedaban en coco-media (publico): cualquiera con la URL veia el comprobante de deposito del
-- cliente, el de devolucion del negocio o las capturas de un reporte de inasistencia.
-- Rutas (mismas carpetas que en coco-media):
--   customers/<cliente>/deposits/<pedido>/<archivo>   comprobante de deposito (cliente)
--   merchants/<negocio>/refunds/<pedido>/<archivo>    comprobante de devolucion (negocio)
--   merchants/<negocio>/reports/<pedido>/<archivo>    evidencia de inasistencia (negocio)
-- Las columnas guardan la RUTA; la app firma una URL de vida corta al mostrarla. Las filas antiguas
-- con URL publica de coco-media siguen funcionando (no se migran archivos).

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('coco-private', 'coco-private', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
ON CONFLICT (id) DO UPDATE SET public = false;

-- Solo esas tres carpetas existen en el bucket privado.
CREATE OR REPLACE FUNCTION public.private_media_kind(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'deposits' THEN 'deposit'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'refunds' THEN 'refund'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'reports' THEN 'report'
  END
  WHERE split_part(p_name, '/', 4) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(p_name, '/', 5) <> ''
$$;

-- Lectura: quien sube (su carpeta), el admin, y las partes del pedido: el cliente y el equipo del
-- negocio ven el deposito y la devolucion; la evidencia de inasistencia solo el negocio y el admin.
-- El pedido debe corresponder a la carpeta (cliente o negocio dueños de la ruta).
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
REVOKE ALL ON FUNCTION public.can_read_private_media(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_private_media(text) TO authenticated;

DROP POLICY IF EXISTS coco_private_read ON storage.objects;
DROP POLICY IF EXISTS coco_private_insert ON storage.objects;
DROP POLICY IF EXISTS coco_private_update ON storage.objects;
DROP POLICY IF EXISTS coco_private_delete ON storage.objects;

CREATE POLICY coco_private_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'coco-private' AND public.can_read_private_media(name));
CREATE POLICY coco_private_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'coco-private' AND public.private_media_kind(name) IS NOT NULL
              AND public.can_write_media(name));
CREATE POLICY coco_private_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'coco-private' AND public.private_media_kind(name) IS NOT NULL
         AND public.can_write_media(name))
  WITH CHECK (bucket_id = 'coco-private' AND public.private_media_kind(name) IS NOT NULL
              AND public.can_write_media(name));
CREATE POLICY coco_private_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'coco-private' AND public.can_write_media(name));

-- Las RPC solo aceptan ya la ruta privada de ESE pedido (nada de URLs publicas nuevas).

CREATE OR REPLACE FUNCTION public.client_report_deposit(p_order_id uuid, p_proof_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, client_id, business_id, status, fulfillment, deposit_amount, deposit_paid_at, deposit_reported_at, client_name
  INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.client_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR ord.deposit_amount <= 0 OR ord.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Esta cita no tiene un apartado por pagar';
  END IF;
  IF ord.deposit_paid_at IS NOT NULL OR ord.deposit_reported_at IS NOT NULL THEN
    RETURN;
  END IF;
  -- El comprobante debe estar en la carpeta privada del propio cliente para esta cita.
  IF p_proof_url IS NULL OR char_length(p_proof_url) > 500
     OR p_proof_url NOT LIKE 'customers/' || auth.uid()::text || '/deposits/' || p_order_id::text || '/%' THEN
    RAISE EXCEPTION 'Sube la foto de tu comprobante de transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders SET deposit_reported_at = now(), deposit_proof_url = p_proof_url WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'orders_updates'),
    'El cliente dice que ya depositó',
    coalesce(ord.client_name, 'Tu cliente') || ' transfirió $' || to_char(ord.deposit_amount, 'FM999999990.00') || ' y subió su comprobante. Revisa tu cuenta y confirma el apartado.',
    jsonb_build_object('type', 'deposit_reported', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.business_confirm_refund(p_order_id uuid, p_evidence_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
BEGIN
  SELECT id, business_id, client_id, deposit_amount, deposit_refund INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'deposit_manage') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.deposit_refund IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Esta cita no tiene un reembolso pendiente';
  END IF;
  IF p_evidence_url IS NULL OR char_length(p_evidence_url) > 500
     OR p_evidence_url NOT LIKE 'merchants/' || ord.business_id::text || '/refunds/' || p_order_id::text || '/%' THEN
    RAISE EXCEPTION 'Sube el comprobante de la transferencia';
  END IF;
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET deposit_refund = 'refunded', deposit_refunded_at = now(), refund_evidence_url = p_evidence_url
  WHERE id = p_order_id;
  PERFORM set_config('coco.service_action', 'off', true);
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Apartado reembolsado',
    'El negocio te devolvió $' || to_char(ord.deposit_amount, 'FM999999990.00') || '. Si no lo recibes, puedes reportarlo.',
    jsonb_build_object('type', 'refund_done', 'orderId', ord.id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.business_report_client(p_order_id uuid, p_reason text, p_evidence_urls text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  rid uuid;
  url text;
BEGIN
  SELECT id, business_id, client_id, fulfillment, status, no_show, deposit_amount INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_business_permission(ord.business_id, 'client_report') THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.fulfillment <> 'service' OR NOT ord.no_show THEN
    RAISE EXCEPTION 'Solo se reporta a un cliente que no asistió a su cita';
  END IF;
  IF ord.deposit_amount > 0 THEN
    RAISE EXCEPTION 'Esta cita tenía apartado: ya lo conservas. Los reportes son para citas sin apartado';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'Cuenta qué pasó (mínimo 10 caracteres)';
  END IF;
  IF p_evidence_urls IS NULL OR cardinality(p_evidence_urls) NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Adjunta de 1 a 5 capturas como evidencia';
  END IF;
  -- Las evidencias deben estar en la carpeta privada del negocio para esta cita.
  FOREACH url IN ARRAY p_evidence_urls LOOP
    IF url IS NULL OR char_length(url) > 500
       OR url NOT LIKE 'merchants/' || ord.business_id::text || '/reports/' || p_order_id::text || '/%' THEN
      RAISE EXCEPTION 'Evidencia no válida';
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.client_reports WHERE order_id = p_order_id) THEN
    RAISE EXCEPTION 'Ya reportaste esta cita';
  END IF;
  INSERT INTO public.client_reports (order_id, business_id, client_id, reason, evidence_urls)
  VALUES (p_order_id, ord.business_id, ord.client_id, left(btrim(p_reason), 500), p_evidence_urls)
  RETURNING id INTO rid;
  RETURN rid;
END $function$;
