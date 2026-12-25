-- Urgente. La 13500 (adjuntos) reescribió private_media_kind sin «fee», «freight» ni «wait»: desde entonces la base
-- rechaza el comprobante para pagar cuotas y la foto de espera de un mandado. Sirve con las apps ya publicadas.
CREATE OR REPLACE FUNCTION public.private_media_kind(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'deposits' THEN 'deposit'
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'attachments' THEN 'attachment'
    WHEN split_part(p_name, '/', 1) = 'customers' AND split_part(p_name, '/', 3) = 'freight' THEN 'freight'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'refunds' THEN 'refund'
    WHEN split_part(p_name, '/', 1) = 'merchants' AND split_part(p_name, '/', 3) = 'reports' THEN 'report'
    WHEN split_part(p_name, '/', 1) IN ('merchants', 'drivers') AND split_part(p_name, '/', 3) = 'fees' THEN 'fee'
    WHEN split_part(p_name, '/', 1) = 'drivers' AND split_part(p_name, '/', 3) = 'wait' THEN 'wait'
  END
  WHERE split_part(p_name, '/', 4) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(p_name, '/', 5) <> ''
$$;
