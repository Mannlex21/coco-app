-- Volver a enlazar a un trabajador sin cuenta que perdió su sesión (otro teléfono, navegador borrado): el dueño saca un
-- código para ESE trabajador y entra con la misma cuenta, así conserva permisos, horario e historial.

-- Con `user_id`, el código es para volver a entrar; sin él, es un alta.
ALTER TABLE public.staff_invites ADD COLUMN user_id uuid REFERENCES public.users(id) ON DELETE CASCADE;

CREATE FUNCTION public.staff_invite_relink(p_link_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  link record;
  bytes bytea;
  new_code text;
  expires timestamptz := now() + interval '5 minutes';
BEGIN
  SELECT s.*, u.name, b.status AS business_status INTO link
  FROM public.business_staff s
  JOIN public.users u ON u.id = s.user_id
  JOIN public.businesses b ON b.id = s.business_id
  WHERE s.id = p_link_id;
  IF NOT FOUND OR NOT public.is_business_owner(link.business_id) THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff_devices WHERE user_id = link.user_id AND business_id = link.business_id) THEN
    RAISE EXCEPTION 'Este trabajador entra con su propia cuenta';
  END IF;
  IF link.status <> 'active' OR link.business_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Este trabajador o tu negocio no están activos';
  END IF;
  -- Una invitación viva por negocio, como en el alta.
  DELETE FROM public.staff_invites WHERE business_id = link.business_id OR expires_at < now();
  LOOP
    bytes := uuid_send(gen_random_uuid());
    SELECT string_agg(substr(abc, get_byte(bytes, i) % 32 + 1, 1), '') INTO new_code FROM generate_series(0, 5) i;
    BEGIN
      INSERT INTO public.staff_invites (code, business_id, name, permissions, notify, expires_at, user_id)
      VALUES (new_code, link.business_id, left(rpad(coalesce(link.name, ''), 2, '·'), 60), link.permissions, link.notify, expires, link.user_id);
      EXIT;
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END LOOP;
  RETURN jsonb_build_object('code', new_code, 'expires_at', expires);
END $$;
REVOKE ALL ON FUNCTION public.staff_invite_relink(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_invite_relink(uuid) TO authenticated;

-- Igual que antes, y además dice de quién es el código si es para volver a entrar.
CREATE OR REPLACE FUNCTION public.staff_invite_claim(p_code text, p_ip text) RETURNS jsonb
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
  RETURN jsonb_build_object('code', inv.code, 'name', inv.name, 'user_id', inv.user_id);
END $$;

-- Alta: liga la cuenta recién creada. Volver a entrar: solo cambia de aparato y cierra lo que hubiera en el anterior.
CREATE OR REPLACE FUNCTION public.staff_invite_finish(p_code text, p_user uuid, p_device text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  inv public.staff_invites;
  v_device text := nullif(left(btrim(coalesce(p_device, '')), 60), '');
BEGIN
  SELECT * INTO inv FROM public.staff_invites WHERE code = p_code AND claimed_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La invitación ya no existe';
  END IF;
  IF inv.user_id IS NOT NULL THEN
    IF inv.user_id IS DISTINCT FROM p_user OR NOT EXISTS (
      SELECT 1 FROM public.business_staff WHERE business_id = inv.business_id AND user_id = p_user AND status = 'active'
    ) THEN
      RAISE EXCEPTION 'La invitación ya no existe';
    END IF;
    UPDATE public.staff_devices SET device = v_device WHERE user_id = p_user AND business_id = inv.business_id;
    -- El aparato perdido deja de entrar y de recibir avisos.
    DELETE FROM public.push_tokens WHERE user_id = p_user;
    DELETE FROM auth.sessions WHERE user_id = p_user;
  ELSE
    -- Sin correo: el interno solo sirve para iniciar sesión y no se muestra.
    UPDATE public.users SET email = NULL, name = inv.name, last_active_business_id = inv.business_id WHERE id = p_user;
    INSERT INTO public.staff_devices (user_id, business_id, device) VALUES (p_user, inv.business_id, v_device);
    INSERT INTO public.business_staff (business_id, user_id, status, permissions, notify, accepted_at)
    VALUES (inv.business_id, p_user, 'active', inv.permissions, inv.notify, now());
  END IF;
  DELETE FROM public.staff_invites WHERE code = p_code;
END $$;

NOTIFY pgrst, 'reload schema';
