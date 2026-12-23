-- Apartar un horario de la agenda para una cita hecha fuera de la app (teléfono, WhatsApp, en persona).
-- Cada apartado ocupa un lugar del cupo: se cuenta en service_slot_free, que ya usan la lista de
-- horarios libres, la reserva y la reprogramación.
CREATE TABLE IF NOT EXISTS public.service_blocks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id      uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  starts_at        timestamptz NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 720),
  note             text CHECK (note IS NULL OR char_length(note) <= 100),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_blocks_business_idx ON public.service_blocks (business_id, starts_at);
ALTER TABLE public.service_blocks ENABLE ROW LEVEL SECURITY;
-- Solo el equipo del negocio lo lee; se escribe con las funciones de abajo.
DROP POLICY IF EXISTS service_blocks_select ON public.service_blocks;
CREATE POLICY service_blocks_select ON public.service_blocks FOR SELECT TO authenticated
  USING (public.has_business_permission(business_id, 'orders_view'));

CREATE OR REPLACE FUNCTION public.service_slot_free(
  p_business uuid, p_at timestamptz, p_exclude uuid DEFAULT NULL, p_duration integer DEFAULT NULL
) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT (
    SELECT count(*) FROM public.orders o
    WHERE o.business_id = p_business AND o.fulfillment = 'service'
      AND o.status IN ('pending', 'accepted')
      AND (p_exclude IS NULL OR o.id <> p_exclude)
      -- Una cita con apartado sin pagar y vencido ya no retiene el horario.
      AND (o.deposit_amount = 0 OR o.deposit_paid_at IS NOT NULL OR o.deposit_due_at IS NULL OR o.deposit_due_at > now())
      AND o.scheduled_for < p_at + make_interval(mins => coalesce(p_duration, b.service_slot_minutes))
      AND o.scheduled_for + make_interval(mins => coalesce(o.duration_minutes, b.service_slot_minutes)) > p_at
  ) + (
    SELECT count(*) FROM public.service_blocks k
    WHERE k.business_id = p_business
      AND k.starts_at < p_at + make_interval(mins => coalesce(p_duration, b.service_slot_minutes))
      AND k.starts_at + make_interval(mins => k.duration_minutes) > p_at
  ) < b.service_capacity
  FROM public.businesses b WHERE b.id = p_business
$$;

CREATE OR REPLACE FUNCTION public.block_service_time(p_business uuid, p_at timestamptz, p_duration integer, p_note text DEFAULT NULL)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT coalesce(public.has_business_permission(p_business, 'orders_respond'), false) THEN
    RAISE EXCEPTION 'No tienes permiso para apartar horarios';
  END IF;
  IF p_at IS NULL OR p_at <= now() OR p_at > now() + interval '60 days' THEN
    RAISE EXCEPTION 'Elige una fecha y hora dentro de los próximos 60 días';
  END IF;
  -- El mismo candado que las reservas: dos a la vez no pasan del cupo.
  PERFORM pg_advisory_xact_lock(hashtext(p_business::text));
  IF NOT coalesce(public.service_slot_free(p_business, p_at, NULL, p_duration), false) THEN
    RAISE EXCEPTION 'Ese horario ya está ocupado';
  END IF;
  INSERT INTO public.service_blocks (business_id, starts_at, duration_minutes, note)
  VALUES (p_business, p_at, p_duration, left(nullif(btrim(coalesce(p_note, '')), ''), 100));
END $$;

CREATE OR REPLACE FUNCTION public.unblock_service_time(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  DELETE FROM public.service_blocks
  WHERE id = p_id AND public.has_business_permission(business_id, 'orders_respond');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el apartado';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.block_service_time(uuid, timestamptz, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_service_time(uuid, timestamptz, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.unblock_service_time(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_service_time(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
