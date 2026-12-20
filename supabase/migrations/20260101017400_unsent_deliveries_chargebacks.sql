-- 1) Pedido a domicilio aceptado que nunca sale: se cancela solo (con o sin costo) y el cliente puede decir que si llego.
-- 2) El negocio puede saber si hay repartidores en linea antes de aceptar.
-- 3) Contracargos: se cargan solos al negocio cuando la regla es clara; el resto lo decide el admin.

-- ---------- 1. Pedidos que nunca salen ----------
-- Intento de ofrecerlo cuando no habia nadie (business_record_no_drivers).
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS no_driver_at timestamptz;

-- Se intento enviar con un independiente: no es culpa del negocio si nadie lo tomo o no habia quien.
CREATE OR REPLACE FUNCTION public.order_was_offered(p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = p_order)
      OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = p_order AND (o.offer_until IS NOT NULL OR o.in_transit_at IS NOT NULL OR o.no_driver_at IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION public.order_was_offered(uuid) FROM PUBLIC, anon, authenticated;

-- Cancelar a mano lo que se intento ofrecer sin exito tampoco cuenta (si no, convendria dejarlo vencer).
CREATE OR REPLACE FUNCTION public.orders_cancel_fee() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  fee numeric;
BEGIN
  IF NEW.fulfillment = 'delivery' AND OLD.driver_id IS NULL AND public.order_was_offered(NEW.id)
     AND NOT EXISTS (SELECT 1 FROM public.order_offers f
                     WHERE f.order_id = NEW.id AND f.closed_at IS NULL AND f.expires_at > now()) THEN
    RETURN NEW;
  END IF;
  IF public.fee_add_strike(NEW.business_id, NULL, NEW.id) > public.platform_setting('free_cancels_month') THEN
    fee := public.fee_after_offers(public.business_fee(NEW.subtotal), NEW.business_id, NULL);
    IF fee > 0 THEN
      NEW.platform_fee := fee;
      PERFORM public.ledger_add(NEW.business_id, NEW.id, 'platform_fee', fee, 'Cancelación de un pedido aceptado');
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.close_stale_orders() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  hrs int := public.platform_setting('order_auto_close_hours')::int;
  r record;
  n int := 0;
BEGIN
  IF hrs <= 0 THEN
    RETURN 0;
  END IF;

  -- Aviso unas 2 horas antes (la tarea corre cada hora: la ventana es de una hora).
  IF hrs > 2 THEN
    FOR r IN
      SELECT o.id, o.business_id, public.order_was_offered(o.id) AS offered FROM public.orders o
      WHERE o.kind = 'business' AND o.fulfillment = 'delivery' AND o.status = 'accepted' AND o.driver_id IS NULL
        AND greatest(o.accepted_at, o.scheduled_for) <= now() - make_interval(hours => hrs - 2)
        AND greatest(o.accepted_at, o.scheduled_for) > now() - make_interval(hours => hrs - 1)
    LOOP
      PERFORM public.send_push(public.business_notify_targets(r.business_id, 'orders_updates'),
        'Pedido sin repartidor',
        'En unas 2 horas se cancela solo' || CASE WHEN r.offered THEN '. Asigna un repartidor o cancélalo.'
          ELSE ' y cuenta como cancelación tuya. Asígnalo u ofrécelo a un independiente.' END,
        jsonb_build_object('type', 'order_updates', 'orderId', r.id));
    END LOOP;
  END IF;

  -- Nunca salio: se cancela. Si el negocio no lo asigno ni lo ofrecio, cuenta como cancelacion suya
  -- (orders_zz_cancel_fee) y el cliente puede decir que si lo recibio.
  FOR r IN
    SELECT o.id, o.business_id, public.order_was_offered(o.id) AS offered FROM public.orders o
    WHERE o.kind = 'business' AND o.fulfillment = 'delivery' AND o.status = 'accepted' AND o.driver_id IS NULL
      AND greatest(o.accepted_at, o.scheduled_for) < now() - make_interval(hours => hrs)
    LIMIT 200
  LOOP
    BEGIN
      UPDATE public.orders
      SET status = 'cancelled',
          cancelled_by = CASE WHEN r.offered THEN 'system' ELSE 'business' END,
          cancellation_reason = CASE WHEN r.offered THEN 'Ningún repartidor tomó el pedido'
                                     ELSE 'El negocio no envió el pedido' END
      WHERE id = r.id;
      -- Las del sistema ya avisan al negocio (orders_push_notify); al cliente le falta.
      IF r.offered THEN
        PERFORM public.send_push(ARRAY[(SELECT o.client_id FROM public.orders o WHERE o.id = r.id)],
          'Pedido cancelado', 'Ningún repartidor tomó tu pedido',
          jsonb_build_object('type', 'order_expired_client', 'orderId', r.id));
      ELSE
        PERFORM public.send_push(public.business_notify_targets(r.business_id, 'orders_updates'),
          'Pedido cancelado', 'No enviaste el pedido y se canceló: cuenta como cancelación tuya.',
          jsonb_build_object('type', 'order_cancelled', 'orderId', r.id));
      END IF;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo cancelar el pedido %: %', r.id, SQLERRM;
    END;
  END LOOP;

  -- Lo que salio y nadie cerro se da por hecho. Un programado cuenta desde su fecha, no desde que se acepto.
  FOR r IN
    SELECT o.id FROM public.orders o
    WHERE ((o.fulfillment = 'service' AND o.status = 'accepted' AND o.scheduled_for < now() - make_interval(hours => hrs))
        OR (o.fulfillment <> 'service' AND greatest(o.accepted_at, o.scheduled_for) < now() - make_interval(hours => hrs)
            AND (o.status IN ('assigned', 'in_transit') OR (o.fulfillment = 'pickup' AND o.status = 'accepted'))))
      AND o.cancel_requested_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.errand_reports e WHERE e.order_id = o.id AND e.status = 'pending')
    LIMIT 200
  LOOP
    BEGIN
      UPDATE public.orders SET status = 'delivered', auto_closed_at = now() WHERE id = r.id;
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo cerrar el pedido %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN n;
END $$;

-- El cliente confirma que lo recibio: en un pedido sin repartidor lo cierra (y se cobra);
-- en uno cancelado solo avisa al admin.
CREATE OR REPLACE FUNCTION public.client_confirm_received(p_order_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  closed_business uuid;
BEGIN
  PERFORM set_config('coco.service_action', 'on', true);
  UPDATE public.orders
  SET status = 'delivered', delivered_at = now(), payment_status = 'paid', client_says_received_at = now()
  WHERE id = p_order_id AND client_id = auth.uid() AND kind = 'business' AND fulfillment = 'delivery'
    AND status = 'accepted' AND driver_id IS NULL
    AND greatest(accepted_at, scheduled_for) < now() - interval '1 hour'
  RETURNING business_id INTO closed_business;
  IF FOUND THEN
    PERFORM public.send_push(public.business_notify_targets(closed_business, 'orders_updates'),
      'Pedido entregado', 'El cliente confirmó que ya recibió su pedido.',
      jsonb_build_object('type', 'order_updates', 'orderId', p_order_id));
  ELSE
    UPDATE public.orders SET client_says_received_at = now()
    WHERE id = p_order_id AND client_id = auth.uid() AND status = 'cancelled'
      AND (cancelled_by IN ('business', 'driver') OR cancellation_reason = 'Ningún repartidor tomó el pedido')
      AND accepted_at IS NOT NULL AND client_says_received_at IS NULL
      AND greatest(created_at, scheduled_for) > now() - interval '7 days';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se puede registrar en este pedido';
    END IF;
  END IF;
  PERFORM set_config('coco.service_action', 'off', true);
END $$;

-- ---------- 2. Hay repartidores en linea ----------
-- Propios disponibles ahora, o algun independiente que cubra el pedido (sin pedido: el municipio del negocio).
CREATE OR REPLACE FUNCTION public.business_has_drivers(p_business uuid, p_order uuid DEFAULT NULL) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NOT public.is_business_member(p_business) THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  RETURN public.pick_auto_driver(p_business) IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.available_independents() AS d(id)
    JOIN public.businesses b ON b.id = p_business
    LEFT JOIN public.orders o ON o.id = p_order AND o.business_id = p_business
    WHERE d.id IS DISTINCT FROM b."ownerId"
      AND CASE WHEN o.id IS NULL
            THEN public.driver_vehicle_ok(d.id, NULL, b.delivery_vehicles)
                 AND EXISTS (SELECT 1 FROM public.driver_coverage c
                             WHERE c.driver_id = d.id AND c.municipality_key = b.municipality_key)
            ELSE public.driver_vehicle_ok(d.id, o.min_vehicle, o.allowed_vehicles)
                 AND public.driver_covers_order(d.id, o.id)
          END);
END $$;
REVOKE ALL ON FUNCTION public.business_has_drivers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_has_drivers(uuid, uuid) TO authenticated;

-- offer_order_to_independents falla sin dejar rastro cuando no hay a quien ofrecer: la app llama aqui y la
-- base comprueba que de verdad no hay nadie. true = ya no cuenta como cancelacion del negocio.
CREATE OR REPLACE FUNCTION public.business_record_no_drivers(p_order_id uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  UPDATE public.orders o SET no_driver_at = now()
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery'
    AND NOT public.business_has_drivers(o.business_id, o.id); -- tambien valida que sea de su negocio
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.business_record_no_drivers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_record_no_drivers(uuid) TO authenticated;

-- ---------- 3. Contracargos ----------
CREATE TABLE IF NOT EXISTS public.chargebacks (
  payment_id  text PRIMARY KEY REFERENCES public.order_payments(mp_payment_id) ON DELETE CASCADE,
  mp_detail   text,
  -- open: en disputa · won: ganado · review: perdido, falta decidir · coco/business/driver: quien lo pago
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'review', 'coco', 'business', 'driver')),
  charged     numeric NOT NULL DEFAULT 0,
  -- false: ese cobro nunca se abonó (duplicado o ya devuelto): a nadie más se le puede cobrar.
  chargeable  boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
ALTER TABLE public.chargebacks ENABLE ROW LEVEL SECURITY; -- solo por funciones

-- Regla de los terminos («Contracargos»). 'review': no hay como saberlo solo.
CREATE OR REPLACE FUNCTION public.chargeback_liability(p_order uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE
    WHEN o.kind = 'errand' OR o.status <> 'delivered' OR o.fulfillment <> 'delivery' THEN 'review'
    WHEN o.driver_id IS NULL OR o.driver_type = 'business' THEN 'business'
    -- Cerrado solo a las 24 h no cuenta como confirmado con PIN.
    WHEN o.pin_required AND o.pin_released_at IS NULL AND o.auto_closed_at IS NULL THEN 'coco'
    WHEN NOT public.geo_valid(o.delivery_location) THEN 'review'
    WHEN public.geo_valid(o.delivered_location) AND NOT o.needs_review THEN 'business'
    ELSE 'driver'
  END
  FROM public.orders o WHERE o.id = p_order
$$;
REVOKE ALL ON FUNCTION public.chargeback_liability(uuid) FROM PUBLIC, anon, authenticated;

-- Carga una sola vez: al negocio lo que se le abono; al repartidor todo lo abonado por el pedido.
CREATE OR REPLACE FUNCTION public.chargeback_apply(p_payment_id text, p_who text) RETURNS numeric
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  o public.orders;
  biz numeric;
  drv numeric;
  total numeric := 0;
  target uuid;
  credited boolean;
BEGIN
  SELECT chargeable INTO credited FROM public.chargebacks
  WHERE payment_id = p_payment_id AND status IN ('open', 'review') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este contracargo ya se resolvió';
  END IF;
  SELECT ord.* INTO o FROM public.orders ord JOIN public.order_payments p ON p.order_id = ord.id
  WHERE p.mp_payment_id = p_payment_id;
  SELECT coalesce(-sum(l.amount), 0) INTO biz FROM public.business_ledger l WHERE l.order_id = o.id AND l.kind = 'card_sale';
  SELECT coalesce(-sum(d.amount), 0) INTO drv FROM public.driver_ledger d WHERE d.order_id = o.id AND d.kind = 'card_sale';
  IF NOT credited THEN
    biz := 0;
    drv := 0;
  END IF;
  IF p_who = 'business' AND o.business_id IS NOT NULL THEN
    total := biz;
    PERFORM public.ledger_add(o.business_id, o.id, 'adjustment', total, 'Contracargo: el cliente desconoció el pago');
    SELECT b."ownerId" INTO target FROM public.businesses b WHERE b.id = o.business_id;
  ELSIF p_who = 'driver' AND o.driver_id IS NOT NULL THEN
    total := biz + drv;
    target := o.driver_id;
    IF total > 0 THEN
      INSERT INTO public.driver_ledger (driver_id, order_id, kind, amount, note)
      VALUES (o.driver_id, o.id, 'adjustment', total, 'Contracargo: el cliente desconoció el pago');
    END IF;
  ELSIF p_who <> 'coco' THEN
    RAISE EXCEPTION 'Este pedido no tiene a quién cargarle así';
  END IF;
  UPDATE public.order_payments SET status = 'refunded', updated_at = now() WHERE mp_payment_id = p_payment_id;
  UPDATE public.chargebacks SET status = p_who, charged = total, resolved_at = now() WHERE payment_id = p_payment_id;
  IF total > 0 AND target IS NOT NULL THEN
    PERFORM public.send_push(ARRAY[target], 'Contracargo',
      'Un cliente desconoció su pago. Se cargaron $' || to_char(total, 'FM999999990.00') || ' a tu cuenta.',
      jsonb_build_object('type', 'billing'));
  END IF;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.chargeback_apply(text, text) FROM PUBLIC, anon, authenticated;

-- Aviso de Mercado Pago (webhook) o del admin. Solo 'settled' (dinero retenido) cobra; con lo demas decide el admin.
CREATE OR REPLACE FUNCTION public.card_chargeback(p_payment_id text, p_detail text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  cb public.chargebacks;
  pay public.order_payments;
  liable text;
  was text;
  is_new boolean;
BEGIN
  SELECT * INTO pay FROM public.order_payments WHERE mp_payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'unknown';
  END IF;
  INSERT INTO public.chargebacks (payment_id, chargeable) VALUES (p_payment_id, pay.status = 'approved') ON CONFLICT DO NOTHING;
  is_new := FOUND;
  SELECT * INTO cb FROM public.chargebacks WHERE payment_id = p_payment_id;
  was := cb.mp_detail;
  IF cb.status IN ('coco', 'business', 'driver') THEN
    RETURN cb.status;
  END IF;
  UPDATE public.chargebacks SET mp_detail = p_detail, status = CASE WHEN status = 'won' THEN 'open' ELSE status END
  WHERE payment_id = p_payment_id;
  SELECT * INTO cb FROM public.chargebacks WHERE payment_id = p_payment_id;

  IF p_detail IS DISTINCT FROM 'settled' THEN
    IF is_new OR was IS DISTINCT FROM p_detail THEN
      PERFORM public.notify_admins('admin_report', 'Contracargo',
        'Pago de $' || to_char(pay.amount, 'FM999999990.00') || ': responde en Mercado Pago con las pruebas de entrega.');
    END IF;
    RETURN cb.status;
  END IF;

  -- El dinero ya no esta: si aun no se habia abonado, que no se abone al entregar.
  UPDATE public.order_payments SET status = 'refunded', updated_at = now() WHERE mp_payment_id = p_payment_id;
  IF cb.status = 'review' THEN
    RETURN 'review';
  END IF;
  liable := CASE WHEN cb.chargeable THEN public.chargeback_liability(pay.order_id) ELSE 'coco' END;
  IF liable IN ('coco', 'business') THEN
    PERFORM public.chargeback_apply(p_payment_id, liable);
  ELSE
    UPDATE public.chargebacks SET status = 'review' WHERE payment_id = p_payment_id;
    liable := 'review';
  END IF;
  PERFORM public.notify_admins('admin_report', 'Contracargo perdido',
    'Pago de $' || to_char(pay.amount, 'FM999999990.00') || ': '
      || CASE liable WHEN 'coco' THEN 'lo asume Coco.' WHEN 'business' THEN 'se cargó al negocio.'
              ELSE 'decide en Pagos con tarjeta quién lo paga.' END);
  RETURN liable;
END $$;
REVOKE ALL ON FUNCTION public.card_chargeback(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.card_chargeback(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.app_admin_chargebacks()
  RETURNS TABLE (payment_id text, order_id uuid, business_name text, driver_name text, amount numeric,
                 status text, mp_detail text, suggested text, charged numeric, created_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT c.payment_id, o.id, b.name::text, d.name::text, p.amount, c.status, c.mp_detail,
         public.chargeback_liability(o.id), c.charged, c.created_at
  FROM public.chargebacks c
  JOIN public.order_payments p ON p.mp_payment_id = c.payment_id
  JOIN public.orders o ON o.id = p.order_id
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  ORDER BY (c.status IN ('review', 'open')) DESC, c.created_at DESC
  LIMIT 50;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_chargebacks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_chargebacks() TO authenticated;

-- En disputa: 'won' (sin cargo) o 'lost' (aplica la regla). Perdido sin regla clara: coco/business/driver.
CREATE OR REPLACE FUNCTION public.app_admin_resolve_chargeback(p_payment_id text, p_who text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  current_status text;
  result text := p_who;
  total numeric := 0;
BEGIN
  PERFORM public.assert_admin();
  SELECT status INTO current_status FROM public.chargebacks WHERE payment_id = p_payment_id FOR UPDATE;
  IF current_status IS NULL OR current_status NOT IN ('open', 'review') THEN
    RAISE EXCEPTION 'Este contracargo ya se resolvió';
  END IF;
  IF p_who IN ('won', 'lost') AND current_status <> 'open' THEN
    RAISE EXCEPTION 'Este contracargo ya se dio por perdido';
  END IF;
  IF p_who = 'won' THEN
    UPDATE public.chargebacks SET status = 'won', resolved_at = now() WHERE payment_id = p_payment_id;
  ELSIF p_who = 'lost' THEN
    result := public.card_chargeback(p_payment_id, 'settled');
  ELSIF p_who IN ('coco', 'business', 'driver') THEN
    total := public.chargeback_apply(p_payment_id, p_who);
  ELSE
    RAISE EXCEPTION 'Elige quién lo paga';
  END IF;
  PERFORM public.admin_log('chargeback', 'payment', p_payment_id, jsonb_build_object('who', result, 'amount', total));
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_resolve_chargeback(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_resolve_chargeback(text, text) TO authenticated;

-- El admin ve quien responderia con la misma regla que se aplica (y no da por confirmado un cierre automatico).
DROP FUNCTION IF EXISTS public.app_admin_orders(text, text, integer, integer);
CREATE FUNCTION public.app_admin_orders(
  p_status text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS TABLE (
  id uuid, status text, kind text, fulfillment text, business_name text, client_name text, driver_name text,
  total numeric, platform_fee numeric, payment_status text, created_at timestamptz,
  needs_review boolean, review_distance_m numeric,
  payment_method text, pin_required boolean, pin_released boolean, own_driver boolean,
  pin_confirmed boolean, liability text
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT o.id, o.status::text, o.kind::text, o.fulfillment::text, b.name::text, o.client_name::text, d.name::text,
         o.total::numeric, o.platform_fee::numeric, o.payment_status::text, o.created_at,
         o.needs_review,
         -- NULL: no habia ubicacion reciente al entregar (o la direccion no tiene pin).
         CASE WHEN o.status = 'delivered' AND public.geo_valid(o.delivery_location) AND public.geo_valid(o.delivered_location)
              THEN round(public.geo_distance_m(o.delivery_location, o.delivered_location)::numeric) END,
         o.payment_method::text, o.pin_required, o.pin_released_at IS NOT NULL, o.driver_type IS NOT DISTINCT FROM 'business',
         o.status = 'delivered' AND o.pin_required AND o.pin_released_at IS NULL AND o.auto_closed_at IS NULL
           AND o.driver_id IS NOT NULL,
         CASE WHEN o.status = 'delivered' THEN public.chargeback_liability(o.id) END
  FROM public.orders o
  LEFT JOIN public.businesses b ON b.id = o.business_id
  LEFT JOIN public.users d ON d.id = o.driver_id
  WHERE (p_status IS NULL
         OR (p_status = 'active' AND o.status IN ('pending', 'accepted', 'assigned', 'in_transit'))
         OR o.status = p_status)
    AND (p_search IS NULL OR btrim(p_search) = ''
         OR b.name ILIKE '%' || btrim(p_search) || '%'
         OR o.client_name ILIKE '%' || btrim(p_search) || '%'
         OR o.id::text ILIKE btrim(p_search) || '%')
  ORDER BY o.created_at DESC NULLS LAST
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END $$;
REVOKE ALL ON FUNCTION public.app_admin_orders(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_orders(text, text, integer, integer) TO authenticated;

-- ---------- 4. Datos del pedido que solo escribe el sistema ----------
-- Negocio y repartidor pueden actualizar la fila, y de estas columnas dependen cobros y pagos. Las apps no las
-- escriben directo; dentro de una funcion SECURITY DEFINER current_user ya no es 'authenticated'.
CREATE OR REPLACE FUNCTION public.orders_system_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND
     ROW(NEW.offer_until, NEW.no_driver_at, NEW.in_transit_at, NEW.report_available_at, NEW.assigned_at, NEW.started_at,
         NEW.auto_closed_at, NEW.client_says_received_at, NEW.driver_fee, NEW.driver_fee_extra, NEW.shipping_credit)
     IS DISTINCT FROM
     ROW(OLD.offer_until, OLD.no_driver_at, OLD.in_transit_at, OLD.report_available_at, OLD.assigned_at, OLD.started_at,
         OLD.auto_closed_at, OLD.client_says_received_at, OLD.driver_fee, OLD.driver_fee_extra, OLD.shipping_credit) THEN
    RAISE EXCEPTION 'Ese dato del pedido solo lo escribe el sistema';
  END IF;
  RETURN NEW;
END $$;
-- «000»: antes que los disparadores que si las escriben.
DROP TRIGGER IF EXISTS orders_000_system_columns ON public.orders;
CREATE TRIGGER orders_000_system_columns BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_system_columns();

NOTIFY pgrst, 'reload schema';
