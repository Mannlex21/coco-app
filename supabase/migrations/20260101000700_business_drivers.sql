-- Repartidores propios: vinculo entre un negocio y una cuenta de repartidor existente.
-- Reemplaza businesses."ownDriverIds" (columna que queda sin uso, no se elimina).
--
-- Flujo (con consentimiento de las dos partes):
--   1. El repartidor genera un codigo de un solo uso (generate_driver_code) y se lo da al dueno.
--   2. El dueno lo canjea (invite_driver_by_code): queda una invitacion 'pending'.
--   3. El repartidor la acepta (respond_driver_invitation): pasa a 'active' y ya se le
--      puede asignar pedidos. Si la rechaza, la invitacion se borra.
--   Atajo: el dueno puede invitar sin codigo a un repartidor que ya es activo en otro de sus
--   negocios (invite_existing_driver); tambien debe aceptar.
--   Cualquiera de los dos puede borrar el vinculo (dueno: quitar/cancelar; repartidor: salirse).

-- ---------- Vinculos ----------
CREATE TABLE IF NOT EXISTS public.business_drivers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  driver_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE (business_id, driver_id)
);
CREATE INDEX IF NOT EXISTS business_drivers_driver_idx ON public.business_drivers (driver_id);

ALTER TABLE public.business_drivers ENABLE ROW LEVEL SECURITY;

-- Escribir (crear, aceptar) solo por las funciones de abajo; leer y borrar, las dos partes.
DROP POLICY IF EXISTS business_drivers_select ON public.business_drivers;
CREATE POLICY business_drivers_select ON public.business_drivers
  FOR SELECT TO authenticated
  USING (driver_id = auth.uid() OR public.is_business_owner(business_id));
DROP POLICY IF EXISTS business_drivers_delete ON public.business_drivers;
CREATE POLICY business_drivers_delete ON public.business_drivers
  FOR DELETE TO authenticated
  USING (driver_id = auth.uid() OR public.is_business_owner(business_id));

-- Los repartidores propios que ya existian en ownDriverIds pasan a activos.
INSERT INTO public.business_drivers (business_id, driver_id, status, accepted_at)
SELECT b.id, u.id, 'active', now()
FROM public.businesses b
CROSS JOIN LATERAL unnest(b."ownDriverIds") AS d(driver_id)
JOIN public.users u ON d.driver_id ~ '^[0-9a-fA-F-]{36}$' AND u.id::text = lower(d.driver_id)
ON CONFLICT (business_id, driver_id) DO NOTHING;

-- El dueno ve el nombre y telefono de sus repartidores (invitados o activos).
DROP POLICY IF EXISTS users_select_related ON public.users;
CREATE POLICY users_select_related ON public.users FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.client_id = users.id OR o.driver_id = users.id)
  OR EXISTS (
    SELECT 1 FROM public.business_drivers bd
    WHERE bd.driver_id = users.id AND public.is_business_owner(bd.business_id)
  )
);

-- ---------- Codigos de un solo uso ----------
-- Sin politicas: solo lo tocan las funciones.
CREATE TABLE IF NOT EXISTS public.driver_link_codes (
  code       text PRIMARY KEY,
  driver_id  uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS driver_link_codes_driver_idx ON public.driver_link_codes (driver_id);
ALTER TABLE public.driver_link_codes ENABLE ROW LEVEL SECURITY;

-- Genera (y reemplaza) el codigo del repartidor: 8 hex, vigente 24 h, un solo uso.
CREATE OR REPLACE FUNCTION public.generate_driver_code() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  new_code text;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede generar un código';
  END IF;

  DELETE FROM public.driver_link_codes WHERE driver_id = auth.uid() OR expires_at <= now();

  LOOP
    new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    BEGIN
      INSERT INTO public.driver_link_codes (code, driver_id, expires_at)
      VALUES (new_code, auth.uid(), now() + interval '24 hours');
      RETURN new_code;
    EXCEPTION WHEN unique_violation THEN
      NULL; -- colision improbable: otro codigo
    END;
  END LOOP;
END $$;

-- El dueno canjea el codigo: crea la invitacion pendiente y consume el codigo.
CREATE OR REPLACE FUNCTION public.invite_driver_by_code(p_business_id uuid, p_code text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  norm_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Fa-f]', '', 'g'));
  found_driver uuid;
  link_id uuid;
BEGIN
  IF NOT public.is_business_owner(p_business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;

  SELECT driver_id INTO found_driver
  FROM public.driver_link_codes
  WHERE code = norm_code AND expires_at > now()
  FOR UPDATE;

  IF found_driver IS NULL THEN
    RAISE EXCEPTION 'Código inválido o vencido';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.business_drivers
    WHERE business_id = p_business_id AND driver_id = found_driver
  ) THEN
    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';
  END IF;

  INSERT INTO public.business_drivers (business_id, driver_id)
  VALUES (p_business_id, found_driver)
  RETURNING id INTO link_id;

  DELETE FROM public.driver_link_codes WHERE code = norm_code;
  RETURN link_id;
END $$;

-- Atajo para duenos con varios negocios: invita (sin codigo) a un repartidor que ya esta
-- activo en OTRO negocio del mismo dueno. El repartidor debe aceptar igualmente, y solo
-- sirve para repartidores que el dueno ya tiene: no permite buscar usuarios.
CREATE OR REPLACE FUNCTION public.invite_existing_driver(p_business_id uuid, p_driver_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link_id uuid;
BEGIN
  IF NOT public.is_business_owner(p_business_id) THEN
    RAISE EXCEPTION 'No eres el dueño de este negocio';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.business_drivers bd
    WHERE bd.driver_id = p_driver_id
      AND bd.business_id <> p_business_id
      AND bd.status = 'active'
      AND public.is_business_owner(bd.business_id)
  ) THEN
    RAISE EXCEPTION 'Ese repartidor no pertenece a ninguno de tus otros negocios';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.business_drivers
    WHERE business_id = p_business_id AND driver_id = p_driver_id
  ) THEN
    RAISE EXCEPTION 'Este repartidor ya está vinculado o tiene una invitación pendiente';
  END IF;

  INSERT INTO public.business_drivers (business_id, driver_id)
  VALUES (p_business_id, p_driver_id)
  RETURNING id INTO link_id;
  RETURN link_id;
END $$;

-- El repartidor responde: aceptar activa el vinculo, rechazar lo borra.
CREATE OR REPLACE FUNCTION public.respond_driver_invitation(p_id uuid, p_accept boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF p_accept THEN
    UPDATE public.business_drivers
    SET status = 'active', accepted_at = now()
    WHERE id = p_id AND driver_id = auth.uid() AND status = 'pending';
  ELSE
    DELETE FROM public.business_drivers
    WHERE id = p_id AND driver_id = auth.uid() AND status = 'pending';
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La invitación no existe o ya fue respondida';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.generate_driver_code() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.invite_driver_by_code(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.invite_existing_driver(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_driver_invitation(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_driver_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_driver_by_code(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_existing_driver(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_driver_invitation(uuid, boolean) TO authenticated;

-- ---------- Asignacion: el repartidor debe estar activo en el negocio ----------
-- Igual que en 20260101000500, con la comprobacion contra business_drivers.
CREATE OR REPLACE FUNCTION public.orders_guard_update() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
  owns boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.delivery_cost IS DISTINCT FROM OLD.delivery_cost
     OR NEW.platform_fee IS DISTINCT FROM OLD.platform_fee
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.delivery_address_text IS DISTINCT FROM OLD.delivery_address_text
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.address_id IS DISTINCT FROM OLD.address_id
     OR NEW.client_name IS DISTINCT FROM OLD.client_name
     OR NEW.client_phone IS DISTINCT FROM OLD.client_phone
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'No se pueden modificar los datos del cliente, los montos ni el vencimiento del pedido';
  END IF;

  IF NEW.cancelled_by = 'system' AND OLD.cancelled_by IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'La cancelacion automatica solo la realiza el sistema';
  END IF;

  owns := public.is_business_owner(OLD.business_id);

  IF owns THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
      RAISE EXCEPTION 'El negocio no puede cambiar el estado de pago';
    END IF;

    IF NEW.status = OLD.status THEN
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        RAISE EXCEPTION 'El repartidor solo se cambia al asignar o liberar el pedido';
      END IF;
    ELSIF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      IF OLD.expires_at IS NOT NULL AND OLD.expires_at <= now() THEN
        RAISE EXCEPTION 'El pedido expiro: ya no se puede aceptar';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'assigned' THEN
      IF NEW.driver_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = OLD.business_id
          AND bd.driver_id = NEW.driver_id
          AND bd.status = 'active'
      ) THEN
        RAISE EXCEPTION 'El repartidor no pertenece al negocio';
      END IF;
      NEW.driver_type := 'business';
    ELSIF OLD.status = 'assigned' AND NEW.status = 'accepted' THEN
      NEW.driver_id := NULL;
      NEW.driver_type := NULL;
    ELSIF OLD.status IN ('pending','accepted','assigned') AND NEW.status = 'cancelled' THEN
      IF NEW.cancellation_reason IS NULL OR btrim(NEW.cancellation_reason) = '' THEN
        RAISE EXCEPTION 'Indica el motivo de la cancelacion';
      END IF;
      NEW.cancelled_by := 'business';
    ELSE
      RAISE EXCEPTION 'Transicion de estado no permitida: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;

  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Que PostgREST vea las tablas y funciones nuevas sin esperar.
NOTIFY pgrst, 'reload schema';
