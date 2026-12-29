-- Empleados sin correo: el dueño los da de alta con nombre y permisos, y el empleado entra con un QR o código de un
-- solo uso. La función `staff-link` crea por detrás una cuenta sin correo, así que permisos, avisos y el registro de
-- actividad siguen funcionando como con cualquier trabajador. Permisos nuevos: atender y cobrar mesas.

CREATE TABLE public.staff_invites (
  code        text PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  permissions jsonb NOT NULL,
  notify      jsonb NOT NULL,
  expires_at  timestamptz NOT NULL,
  claimed_at  timestamptz
);
ALTER TABLE public.staff_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_invites FROM anon, authenticated;
-- El dueño solo mira si su invitación sigue ahí (desaparece cuando la canjean).
GRANT SELECT ON public.staff_invites TO authenticated;
CREATE POLICY staff_invites_owner ON public.staff_invites FOR SELECT TO authenticated
  USING (public.is_business_owner(business_id));

CREATE TABLE public.staff_invite_fails (
  ip text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_invite_fails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_invite_fails FROM anon, authenticated;

-- Cuentas creadas para un empleado: al desvincularlas se cierran.
CREATE TABLE public.staff_devices (
  user_id     uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  device      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_devices FROM anon, authenticated;
GRANT SELECT ON public.staff_devices TO authenticated;
CREATE POLICY staff_devices_select ON public.staff_devices FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_business_owner(business_id));

-- ---------- Permisos ----------
-- Una sola regla para quien edita a un trabajador y para quien lo da de alta.
CREATE FUNCTION public.staff_clean_permissions(p_permissions jsonb) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE SET search_path = ''
  AS $$
DECLARE
  perm_keys constant text[] := ARRAY['orders_view','orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage',
    'client_report','catalog_view','catalog_edit','prices_edit','business_toggle','hours_edit','sales_view','reviews_view','drivers_manage',
    'tables_serve','tables_charge'];
  perms jsonb := coalesce(p_permissions, '{}'::jsonb);
  k text;
BEGIN
  IF jsonb_typeof(perms) <> 'object' THEN
    RAISE EXCEPTION 'Permisos no válidos';
  END IF;
  FOR k IN SELECT jsonb_object_keys(perms) LOOP
    IF NOT (k = ANY (perm_keys)) OR jsonb_typeof(perms -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Permiso no válido: %', k;
    END IF;
  END LOOP;
  perms := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(perms) WHERE value = 'true'::jsonb);
  IF perms ?| ARRAY['orders_respond','orders_advance','orders_assign','orders_cancel','deposit_manage','client_report'] THEN
    perms := perms || '{"orders_view": true}'::jsonb;
  END IF;
  IF perms ? 'prices_edit' THEN perms := perms || '{"catalog_edit": true}'::jsonb; END IF;
  IF perms ? 'catalog_edit' THEN perms := perms || '{"catalog_view": true}'::jsonb; END IF;
  IF perms ? 'tables_charge' THEN perms := perms || '{"tables_serve": true}'::jsonb; END IF;
  RETURN perms;
END $$;
REVOKE ALL ON FUNCTION public.staff_clean_permissions(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.business_set_staff_access(p_link_id uuid, p_permissions jsonb, p_notify jsonb, p_schedule jsonb DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  link record;
  notify_keys constant text[] := ARRAY['orders_new','orders_updates','drivers'];
  perms jsonb;
  notif jsonb := coalesce(p_notify, '{}'::jsonb);
  k text;
BEGIN
  SELECT * INTO link FROM public.business_staff WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_business_owner(link.business_id) THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;
  perms := public.staff_clean_permissions(p_permissions);
  IF jsonb_typeof(notif) <> 'object' THEN
    RAISE EXCEPTION 'Permisos no válidos';
  END IF;
  IF p_schedule IS NOT NULL THEN
    IF jsonb_typeof(p_schedule) <> 'object' OR jsonb_typeof(p_schedule->'days') <> 'array' OR jsonb_array_length(p_schedule->'days') = 0
       OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_schedule->'days') d WHERE d !~ '^[0-6]$')
       OR coalesce(p_schedule->>'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR coalesce(p_schedule->>'end', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR (p_schedule->>'start')::time = (p_schedule->>'end')::time THEN
      RAISE EXCEPTION 'Horario no válido';
    END IF;
    p_schedule := jsonb_build_object('days', p_schedule->'days', 'start', p_schedule->>'start', 'end', p_schedule->>'end');
  END IF;
  FOR k IN SELECT jsonb_object_keys(notif) LOOP
    IF NOT (k = ANY (notify_keys)) OR jsonb_typeof(notif -> k) <> 'boolean' THEN
      RAISE EXCEPTION 'Aviso no válido: %', k;
    END IF;
  END LOOP;
  notif := (SELECT coalesce(jsonb_object_agg(key, true), '{}'::jsonb) FROM jsonb_each(notif) WHERE value = 'true'::jsonb);
  UPDATE public.business_staff SET permissions = perms, notify = notif, schedule = p_schedule WHERE id = p_link_id;
  PERFORM public.log_business_activity(link.business_id, 'staff_access_changed', NULL,
    jsonb_build_object('staff', (SELECT name FROM public.users WHERE id = link.user_id), 'permissions', perms, 'schedule', p_schedule));
END $$;

-- ---------- Alta ----------
CREATE FUNCTION public.staff_invite_create(p_business uuid, p_name text, p_permissions jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  biz record;
  perms jsonb;
  v_name text := btrim(coalesce(p_name, ''));
  bytes bytea;
  new_code text;
  expires timestamptz := now() + interval '5 minutes';
BEGIN
  IF NOT public.is_business_owner(p_business) THEN
    RAISE EXCEPTION 'Solo el dueño puede agregar trabajadores';
  END IF;
  SELECT status, max_staff INTO biz FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF biz.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Tu negocio aún no está activo: podrás agregar trabajadores cuando la plataforma lo apruebe';
  END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'Escribe el nombre del trabajador';
  END IF;
  perms := public.staff_clean_permissions(p_permissions);
  -- Una invitación viva por negocio: pedir otro código anula el anterior.
  DELETE FROM public.staff_invites WHERE business_id = p_business OR expires_at < now();
  IF (SELECT count(*) FROM public.business_staff WHERE business_id = p_business) >= biz.max_staff THEN
    RAISE EXCEPTION 'Llegaste al límite de % trabajadores de tu negocio. Contacta a Coco para ampliarlo', biz.max_staff;
  END IF;
  LOOP
    bytes := uuid_send(gen_random_uuid());
    SELECT string_agg(substr(abc, get_byte(bytes, i) % 32 + 1, 1), '') INTO new_code FROM generate_series(0, 5) i;
    BEGIN
      INSERT INTO public.staff_invites (code, business_id, name, permissions, notify, expires_at)
      VALUES (new_code, p_business, v_name, perms,
              CASE WHEN perms ? 'orders_view' THEN '{"orders_new": true, "orders_updates": true}'::jsonb ELSE '{}'::jsonb END,
              expires);
      EXIT;
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END LOOP;
  RETURN jsonb_build_object('code', new_code, 'expires_at', expires);
END $$;
REVOKE ALL ON FUNCTION public.staff_invite_create(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_invite_create(uuid, text, jsonb) TO authenticated;

-- ---------- Canje (solo la función `staff-link`, con la llave de servicio) ----------
-- Aparta la invitación. NULL = código malo: se devuelve en vez de fallar para que el intento quede contado.
CREATE FUNCTION public.staff_invite_claim(p_code text, p_ip text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  inv public.staff_invites;
BEGIN
  DELETE FROM public.staff_invite_fails WHERE at < now() - interval '10 minutes';
  IF (SELECT count(*) >= 200 OR count(*) FILTER (WHERE ip = coalesce(p_ip, '')) >= 8 FROM public.staff_invite_fails) THEN
    RAISE EXCEPTION 'Demasiados intentos. Espera unos minutos.';
  END IF;
  UPDATE public.staff_invites SET claimed_at = now()
  WHERE code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    AND claimed_at IS NULL AND expires_at > now()
  RETURNING * INTO inv;
  IF inv.code IS NULL THEN
    INSERT INTO public.staff_invite_fails (ip) VALUES (coalesce(p_ip, ''));
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('code', inv.code, 'name', inv.name);
END $$;
REVOKE ALL ON FUNCTION public.staff_invite_claim(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_invite_claim(text, text) TO service_role;

-- Liga la cuenta recién creada con el negocio de la invitación.
CREATE FUNCTION public.staff_invite_finish(p_code text, p_user uuid, p_device text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  inv public.staff_invites;
BEGIN
  SELECT * INTO inv FROM public.staff_invites WHERE code = p_code AND claimed_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La invitación ya no existe';
  END IF;
  -- Sin correo: el interno solo sirve para iniciar sesión y no se muestra.
  UPDATE public.users SET email = NULL, name = inv.name, last_active_business_id = inv.business_id WHERE id = p_user;
  INSERT INTO public.staff_devices (user_id, business_id, device)
  VALUES (p_user, inv.business_id, nullif(left(btrim(coalesce(p_device, '')), 60), ''));
  INSERT INTO public.business_staff (business_id, user_id, status, permissions, notify, accepted_at)
  VALUES (inv.business_id, p_user, 'active', inv.permissions, inv.notify, now());
  DELETE FROM public.staff_invites WHERE code = p_code;
END $$;
REVOKE ALL ON FUNCTION public.staff_invite_finish(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_invite_finish(text, uuid, text) TO service_role;

-- ---------- Avisos del equipo ----------
-- Igual que antes, más: alta directa (con QR) y cierre de la cuenta sin correo al desvincular.
CREATE OR REPLACE FUNCTION public.business_staff_events() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  biz record;
  who text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = OLD.business_id;
    IF NOT FOUND THEN RETURN OLD; END IF;
    SELECT name INTO who FROM public.users WHERE id = OLD.user_id;
    IF auth.uid() = OLD.user_id THEN
      IF OLD.status = 'active' THEN
        PERFORM public.send_push(ARRAY[biz."ownerId"], 'Un trabajador salió del equipo', coalesce(who, 'Un trabajador') || ' dejó ' || biz.name || '.',
          jsonb_build_object('type', 'staff_left'));
      END IF;
    ELSIF auth.uid() IS NOT NULL THEN
      PERFORM public.send_push(ARRAY[OLD.user_id], CASE WHEN OLD.status = 'pending' THEN 'Invitación cancelada' ELSE 'Ya no formas parte del equipo' END,
        biz.name || CASE WHEN OLD.status = 'pending' THEN ' canceló su invitación.' ELSE ' te quitó del equipo.' END,
        jsonb_build_object('type', 'staff_removed'));
    END IF;
    IF OLD.status <> 'pending' OR auth.uid() <> OLD.user_id THEN
      PERFORM public.log_business_activity(OLD.business_id, CASE WHEN auth.uid() = OLD.user_id THEN 'staff_left' ELSE 'staff_removed' END, NULL,
        jsonb_build_object('staff', who));
    END IF;
    -- La cuenta sin correo no sirve para nada más: se cierra. Se conserva la fila por el historial.
    IF EXISTS (SELECT 1 FROM public.staff_devices WHERE user_id = OLD.user_id AND business_id = OLD.business_id) THEN
      DELETE FROM public.staff_devices WHERE user_id = OLD.user_id;
      DELETE FROM public.push_tokens WHERE user_id = OLD.user_id;
      DELETE FROM auth.sessions WHERE user_id = OLD.user_id;
      -- No 'infinity': el servicio de cuentas no sabe leerla y responde 500.
      UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = OLD.user_id;
    END IF;
    RETURN OLD;
  END IF;

  SELECT name, "ownerId" INTO biz FROM public.businesses WHERE id = NEW.business_id;
  SELECT name INTO who FROM public.users WHERE id = NEW.user_id;
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    PERFORM public.send_push(ARRAY[NEW.user_id], 'Invitación de un negocio', biz.name || ' te invitó a trabajar en su equipo. Acepta desde tu perfil.',
      jsonb_build_object('type', 'staff_invitation'));
    PERFORM public.log_business_activity(NEW.business_id, 'staff_invited', NULL, jsonb_build_object('staff', who));
  ELSIF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status = 'pending') THEN
    PERFORM public.send_push(ARRAY[biz."ownerId"], 'Nuevo trabajador',
      coalesce(who, 'Alguien') || CASE WHEN TG_OP = 'INSERT' THEN ' entró a ' || biz.name || ' con tu código.'
                                       ELSE ' aceptó unirse a ' || biz.name || '. Elige qué puede hacer.' END,
      jsonb_build_object('type', 'staff_joined'));
    PERFORM public.log_business_activity(NEW.business_id, 'staff_joined', NULL, jsonb_build_object('staff', who));
  END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
