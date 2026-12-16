-- Automatización de pruebas internas: un NEGOCIO y un REPARTIDOR concretos.
--
--   Negocio:   negocio.abarrotes@coco.test  (Abarrotes Doña Chuy)
--   Repartidor: repartidor.prueba@coco.test (el que crea supabase/seeds/create_test_driver.sql)
--
-- Qué hace: cuando un cliente crea un pedido A DOMICILIO en ese negocio, un job de pg_cron (cada 10 s) lo
-- lleva por el flujo real, un paso cada `step_delay` (20 s por defecto):
--
--   pending --(acepta el negocio)--> accepted --(se anuncia a independientes)--> assigned
--           --(el repartidor lo toma y se libera el PIN)--> in_transit --(el repartidor entrega)--> delivered
--
-- Usa las funciones reales (offer_order_to_independents, accept_independent_order, business_release_delivery_pin,
-- confirm_delivery) suplantando al usuario correspondiente con auth.uid(), así que se respetan permisos, guardias,
-- notificaciones, cuentas y Realtime. No toca pedidos de otros negocios ni a otros repartidores.
--
-- El PIN se libera solo a los pocos segundos de que el repartidor toma el pedido, para no depender de que el
-- cliente lo dicte.
--
-- Apagar / encender:   UPDATE public.qa_auto_flow SET enabled = false;  (o true)
-- Cambiar el ritmo:    UPDATE public.qa_auto_flow SET step_delay = interval '30 seconds';
-- Quitar todo:         SELECT cron.unschedule('qa-auto-abarrotes');
--                      DROP TABLE public.qa_auto_flow_orders, public.qa_auto_flow_log, public.qa_auto_flow;

-- ---------------------------------------------------------------------------------------------------------
-- Configuración: una fila por negocio simulado.
-- ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa_auto_flow (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  enabled     boolean NOT NULL DEFAULT true,
  step_delay  interval NOT NULL DEFAULT interval '20 seconds',
  since       timestamptz NOT NULL DEFAULT now(),  -- solo pedidos creados a partir de aquí
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.qa_auto_flow ENABLE ROW LEVEL SECURITY; -- sin políticas: solo el job y el SQL del dueño
COMMENT ON TABLE public.qa_auto_flow IS 'Pruebas internas: automatiza pedidos de un solo negocio. No usar en producción para clientes reales.';

-- Cola de pedidos en simulación: un paso por fila, con su hora de ejecución.
CREATE TABLE IF NOT EXISTS public.qa_auto_flow_orders (
  order_id     uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  business_id  uuid NOT NULL,
  driver_id    uuid NOT NULL,
  step         text NOT NULL,
  next_step_at timestamptz NOT NULL,
  attempts     integer NOT NULL DEFAULT 0,
  last_error   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qa_auto_flow_orders_step_check
    CHECK (step IN ('accept', 'offer', 'driver_accept', 'in_transit', 'delivered'))
);
CREATE INDEX IF NOT EXISTS qa_auto_flow_orders_due_idx
  ON public.qa_auto_flow_orders (business_id, next_step_at);
ALTER TABLE public.qa_auto_flow_orders ENABLE ROW LEVEL SECURITY;

-- Bitácora de lo que hizo la automatización (para revisar que la simulación va bien).
CREATE TABLE IF NOT EXISTS public.qa_auto_flow_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   uuid,
  step       text,
  ok         boolean NOT NULL,
  detail     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.qa_auto_flow_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS qa_auto_flow_log_created_idx ON public.qa_auto_flow_log (created_at DESC);

-- ---------------------------------------------------------------------------------------------------------
-- Suplantación: fija auth.uid() = p_user dentro de la transacción del job (NULL = sin sesión).
-- ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.qa_auto_flow_act_as(p_user uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  PERFORM set_config('request.jwt.claim.role', CASE WHEN p_user IS NULL THEN '' ELSE 'authenticated' END, true);
  PERFORM set_config('request.jwt.claims',
    CASE WHEN p_user IS NULL THEN ''
         ELSE json_build_object('sub', p_user::text, 'role', 'authenticated', 'aud', 'authenticated')::text END,
    true);
END $$;
REVOKE ALL ON FUNCTION public.qa_auto_flow_act_as(uuid) FROM PUBLIC, anon, authenticated;

-- Libera el PIN de entrega si el pedido lo pide y aún no se ha liberado (idempotente, nunca rompe la simulación).
CREATE OR REPLACE FUNCTION public.qa_auto_flow_release_pin(p_order uuid, p_owner uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = p_order AND o.pin_required AND o.pin_released_at IS NULL
      AND o.driver_id IS NOT NULL AND o.status IN ('assigned', 'in_transit')
  ) THEN
    PERFORM public.qa_auto_flow_act_as(p_owner);
    PERFORM public.business_release_delivery_pin(p_order);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL; -- si el negocio tiene el PIN desactivado o el pedido cambió, se sigue con el flujo
END $$;
REVOKE ALL ON FUNCTION public.qa_auto_flow_release_pin(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Tick: lo llama pg_cron cada 10 s.
-- ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.qa_auto_flow_tick() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  cfg        record;
  q          record;
  v_owner    uuid;
  v_status   text;
  v_driver   uuid;
  v_after    text;
  v_drv_after uuid;
  v_next     text;
  v_stop     boolean;
  v_detail   text;
  v_err      text;
  v_steps    integer := 0;
BEGIN
  FOR cfg IN SELECT * FROM public.qa_auto_flow WHERE enabled LOOP
    SELECT b."ownerId" INTO v_owner FROM public.businesses b WHERE b.id = cfg.business_id;
    IF v_owner IS NULL THEN
      CONTINUE;
    END IF;

    -- 1. Pedidos nuevos de ESE negocio (a domicilio, recientes) entran a la cola.
    INSERT INTO public.qa_auto_flow_orders AS t (order_id, business_id, driver_id, step, next_step_at)
    SELECT o.id, o.business_id, cfg.driver_id, 'accept', now() + cfg.step_delay
    FROM public.orders o
    WHERE o.business_id = cfg.business_id
      AND o.kind = 'business'
      AND o.fulfillment = 'delivery'
      AND o.status = 'pending'
      AND o.created_at >= cfg.since
    ON CONFLICT (order_id) DO NOTHING;

    -- 2. Con pedidos en cola se mantienen frescos el latido y el "En línea" del repartidor de prueba
    --    (solo si sigue activo y aprobado; nunca se reactiva a una cuenta suspendida o rechazada).
    IF EXISTS (SELECT 1 FROM public.qa_auto_flow_orders WHERE business_id = cfg.business_id) THEN
      IF EXISTS (
        SELECT 1 FROM public.users u
        JOIN public.user_roles r ON r.user_id = u.id AND r.role = 'driver'
        WHERE u.id = cfg.driver_id AND u.status = 'active' AND r.status = 'active' AND r.approval = 'approved'
      ) THEN
        INSERT INTO public.driver_availability AS a (driver_id, is_online, independent_mode, updated_at)
        VALUES (cfg.driver_id, true, true, now())
        ON CONFLICT (driver_id) DO UPDATE SET is_online = true, updated_at = now()
          WHERE NOT a.is_online;
        INSERT INTO public.driver_presence AS p (driver_id, last_seen_at)
        VALUES (cfg.driver_id, now())
        ON CONFLICT (driver_id) DO UPDATE SET last_seen_at = now();
      END IF;
    END IF;

    -- 3. Pasos vencidos.
    FOR q IN
      SELECT * FROM public.qa_auto_flow_orders
      WHERE business_id = cfg.business_id AND next_step_at <= now()
      ORDER BY next_step_at
      FOR UPDATE SKIP LOCKED
    LOOP
      v_next := NULL; v_stop := false; v_detail := NULL; v_err := NULL;

      BEGIN
        SELECT o.status, o.driver_id INTO v_status, v_driver
        FROM public.orders o WHERE o.id = q.order_id FOR UPDATE;

        IF NOT FOUND THEN
          v_stop := true; v_detail := 'pedido eliminado';
        ELSIF v_status IN ('cancelled', 'delivered') THEN
          v_stop := true; v_detail := 'pedido ' || v_status;
        ELSIF q.step = 'accept' THEN
          IF v_status = 'pending' THEN
            PERFORM public.qa_auto_flow_act_as(v_owner);
            UPDATE public.orders SET status = 'accepted' WHERE id = q.order_id AND status = 'pending';
          END IF;
          SELECT o.status INTO v_after FROM public.orders o WHERE o.id = q.order_id;
          IF v_after = 'accepted' THEN
            v_next := 'offer';
          ELSE
            v_stop := true; v_detail := 'no se pudo aceptar (' || coalesce(v_after, '?') || ')';
          END IF;

        ELSIF q.step = 'offer' THEN
          IF v_status = 'accepted' AND v_driver IS NULL THEN
            PERFORM public.qa_auto_flow_act_as(v_owner);
            PERFORM public.offer_order_to_independents(q.order_id);
            v_next := 'driver_accept';
          ELSIF v_driver IS NOT NULL THEN
            v_stop := true; v_detail := 'tomado por otro repartidor';
          ELSE
            v_stop := true; v_detail := 'estado inesperado: ' || v_status;
          END IF;

        ELSIF q.step = 'driver_accept' THEN
          IF v_status = 'accepted' AND v_driver IS NULL THEN
            PERFORM public.qa_auto_flow_act_as(cfg.driver_id);
            PERFORM public.accept_independent_order(q.order_id);
          END IF;
          SELECT o.status, o.driver_id INTO v_after, v_drv_after FROM public.orders o WHERE o.id = q.order_id;
          IF v_after IN ('assigned', 'in_transit') AND v_drv_after = cfg.driver_id THEN
            PERFORM public.qa_auto_flow_release_pin(q.order_id, v_owner);
            v_next := 'in_transit';
          ELSIF v_after = 'delivered' THEN
            v_stop := true; v_detail := 'entregado';
          ELSE
            v_stop := true; v_detail := 'no quedó asignado al repartidor de prueba (' || coalesce(v_after, '?') || ')';
          END IF;

        ELSIF q.step = 'in_transit' THEN
          IF v_driver IS DISTINCT FROM cfg.driver_id THEN
            v_stop := true; v_detail := 'el pedido no es del repartidor de prueba';
          ELSE
            PERFORM public.qa_auto_flow_release_pin(q.order_id, v_owner);
            IF v_status = 'assigned' THEN
              PERFORM public.qa_auto_flow_act_as(cfg.driver_id);
              UPDATE public.orders SET status = 'in_transit'
              WHERE id = q.order_id AND status = 'assigned' AND driver_id = cfg.driver_id;
            END IF;
            SELECT o.status INTO v_after FROM public.orders o WHERE o.id = q.order_id;
            IF v_after = 'in_transit' THEN
              v_next := 'delivered';
            ELSE
              v_stop := true; v_detail := 'no se pudo poner en camino (' || coalesce(v_after, '?') || ')';
            END IF;
          END IF;

        ELSIF q.step = 'delivered' THEN
          IF v_status = 'in_transit' AND v_driver = cfg.driver_id THEN
            PERFORM public.qa_auto_flow_act_as(cfg.driver_id);
            IF NOT public.confirm_delivery(q.order_id, NULL) THEN
              RAISE EXCEPTION 'confirm_delivery devolvió false';
            END IF;
          END IF;
          SELECT o.status INTO v_after FROM public.orders o WHERE o.id = q.order_id;
          IF v_after = 'delivered' THEN
            v_stop := true; v_detail := 'entregado';
          ELSE
            RAISE EXCEPTION 'no se pudo confirmar la entrega (%)', v_after;
          END IF;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_err := SQLERRM;
      END;

      v_steps := v_steps + 1;

      IF v_err IS NOT NULL THEN
        INSERT INTO public.qa_auto_flow_log (order_id, step, ok, detail)
        VALUES (q.order_id, q.step, false, v_err);
        IF q.attempts + 1 >= 20 THEN
          DELETE FROM public.qa_auto_flow_orders WHERE order_id = q.order_id; -- se rinde: revisar la bitácora
        ELSE
          UPDATE public.qa_auto_flow_orders
          SET attempts = attempts + 1, last_error = v_err, next_step_at = now() + interval '15 seconds'
          WHERE order_id = q.order_id;
        END IF;
      ELSIF v_stop THEN
        DELETE FROM public.qa_auto_flow_orders WHERE order_id = q.order_id;
        INSERT INTO public.qa_auto_flow_log (order_id, step, ok, detail)
        VALUES (q.order_id, q.step, true, coalesce(v_detail, 'fin'));
      ELSE
        UPDATE public.qa_auto_flow_orders
        SET step = v_next, next_step_at = now() + cfg.step_delay, attempts = 0, last_error = NULL
        WHERE order_id = q.order_id;
        INSERT INTO public.qa_auto_flow_log (order_id, step, ok, detail)
        VALUES (q.order_id, q.step, true, 'siguiente: ' || v_next);
      END IF;
    END LOOP;
  END LOOP;

  PERFORM public.qa_auto_flow_act_as(NULL);
  RETURN v_steps;
END $$;
REVOKE ALL ON FUNCTION public.qa_auto_flow_tick() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Alta para el negocio y el repartidor de prueba + job de pg_cron.
-- ---------------------------------------------------------------------------------------------------------
INSERT INTO public.qa_auto_flow (business_id, driver_id, enabled, step_delay, since)
SELECT b.id, u.id, true, interval '20 seconds', now()
FROM public.businesses b
JOIN public.users owner_user ON owner_user.id = b."ownerId"
JOIN public.users u ON u.email = 'repartidor.prueba@coco.test'
WHERE owner_user.email = 'negocio.abarrotes@coco.test'
ON CONFLICT (business_id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'qa-auto-abarrotes') THEN
    PERFORM cron.unschedule('qa-auto-abarrotes');
  END IF;
  PERFORM cron.schedule('qa-auto-abarrotes', '10 seconds', 'select public.qa_auto_flow_tick()');
END $$;
