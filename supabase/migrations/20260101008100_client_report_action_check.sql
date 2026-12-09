-- Corrige 8000: con p_action NULL la validacion (NULL NOT IN ...) no se evaluaba y el reporte se resolvia sin accion.
-- p_upheld = false desestima; con true, p_action es 'warning' (aviso al cliente) o 'suspend' (cuenta suspendida).
CREATE OR REPLACE FUNCTION public.app_admin_resolve_client_report(p_id uuid, p_upheld boolean, p_note text, p_action text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  rep record;
  owner_id uuid;
BEGIN
  PERFORM public.assert_admin();
  IF p_upheld AND coalesce(p_action, '') NOT IN ('warning', 'suspend') THEN
    RAISE EXCEPTION 'Elige una advertencia o la suspensión';
  END IF;
  IF NOT p_upheld AND p_action IS NOT NULL THEN
    RAISE EXCEPTION 'Solo se sanciona cuando el reporte procede';
  END IF;
  SELECT * INTO rep FROM public.client_reports WHERE id = p_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado o ya resuelto';
  END IF;
  UPDATE public.client_reports
  SET status = CASE WHEN p_upheld THEN 'upheld' ELSE 'dismissed' END, action = CASE WHEN p_upheld THEN p_action END,
      admin_note = nullif(btrim(coalesce(p_note, '')), ''), resolved_at = now()
  WHERE id = p_id;
  IF p_upheld AND p_action = 'suspend' THEN
    PERFORM public.admin_set_user_status(rep.client_id, 'suspended');
  END IF;
  IF p_upheld THEN
    PERFORM public.send_push(
      ARRAY[rep.client_id],
      CASE WHEN p_action = 'suspend' THEN 'Tu cuenta fue suspendida' ELSE 'Advertencia de la plataforma' END,
      CASE WHEN p_action = 'suspend' THEN 'Faltaste a una cita sin avisar y reincidir tiene consecuencias. Tu cuenta quedó suspendida; contáctanos si crees que es un error.'
        ELSE 'Faltaste a una cita sin avisar. Si vuelve a pasar tu cuenta podría suspenderse. Cancela con tiempo si no puedes asistir.' END,
      jsonb_build_object('type', 'client_warning', 'orderId', rep.order_id)
    );
  END IF;
  SELECT "ownerId" INTO owner_id FROM public.businesses WHERE id = rep.business_id;
  PERFORM public.send_push(
    ARRAY[owner_id],
    'Reporte revisado',
    CASE WHEN p_upheld THEN 'Revisamos tu reporte y tomamos medidas con el cliente.' ELSE 'Revisamos tu reporte y no pudimos comprobar la falta.' END,
    jsonb_build_object('type', 'client_report', 'orderId', rep.order_id)
  );
  PERFORM public.admin_log(CASE WHEN p_upheld THEN 'client_report_upheld' ELSE 'client_report_dismissed' END, 'client_report', p_id::text,
                           jsonb_build_object('note', p_note, 'action', p_action));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_resolve_client_report(uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_client_report(uuid, boolean, text, text) TO authenticated;
