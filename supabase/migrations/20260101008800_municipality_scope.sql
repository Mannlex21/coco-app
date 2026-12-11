-- Alcance por municipio 1/4: dirección obligatoria, alcance del negocio y directorio filtrado por municipio.
--
-- La unidad es el MUNICIPIO, con clave "Estado|Municipio" del catálogo public.mx_municipalities (migración 8700,
-- mismos nombres que shared/data/mexicoGeo). Dos partes solo se enlazan si comparten municipio:
--  * user_addresses.municipality_key / businesses.municipality_key: se calculan en la base desde address_parts.
--    Una dirección de usuario sin estado y municipio del catálogo se rechaza.
--  * Dirección predeterminada: siempre hay exactamente una si el usuario tiene direcciones. Solo cambia con
--    set_default_address. No se puede borrar la predeterminada (ni, por tanto, la única); borrar la cuenta sí.
--  * business_coverage: municipios que atiende cada negocio. Su propio municipio entra solo y no se puede quitar.
--  * Lectura de negocios (RLS): un negocio activo solo lo ve quien tiene su dirección predeterminada en el alcance
--    del negocio (más dueño, personal, admin y las partes de sus pedidos, como antes).
--  * client_directory(): directorio del cliente (activos, con catálogo y que atienden su municipio).
--  * orders_scope_check: al crear pedidos. Domicilio = municipio de la dirección de ENTREGA (address_id, propia);
--    recoger y citas = municipio de la predeterminada; mandados = dirección de entrega guardada con municipio.
--  * create_errand recibe p_delivery_address_id.
--  * Datos: completa municipio y alcance en lo existente y da una dirección en Nayarit|Tuxpan a las cuentas de prueba.
--
-- Reversible: borrar triggers, funciones nuevas, business_coverage y las columnas municipality_key; restaurar
-- businesses_select (migración 8300/6500) y create_errand (migración 7800).

-- ---------- Clave de municipio ----------
CREATE OR REPLACE FUNCTION public.municipality_key(p_parts jsonb) RETURNS text
  LANGUAGE sql STABLE SET search_path = ''
  AS $$
  SELECT m.key FROM public.mx_municipalities m
  WHERE p_parts IS NOT NULL AND jsonb_typeof(p_parts) = 'object'
    AND m.state = btrim(p_parts->>'state') AND m.municipality = btrim(p_parts->>'municipality')
$$;
GRANT EXECUTE ON FUNCTION public.municipality_key(jsonb) TO anon, authenticated, service_role;

ALTER TABLE public.user_addresses ADD COLUMN IF NOT EXISTS municipality_key text REFERENCES public.mx_municipalities(key);
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS municipality_key text REFERENCES public.mx_municipalities(key);

UPDATE public.user_addresses SET municipality_key = public.municipality_key(address_parts);
UPDATE public.businesses SET municipality_key = public.municipality_key(address_parts);

-- Una sola predeterminada por usuario: si había varias se queda la más antigua; si no había, la más antigua lo es.
UPDATE public.user_addresses a SET is_default = false
WHERE a.is_default AND EXISTS (
  SELECT 1 FROM public.user_addresses o
  WHERE o.user_id = a.user_id AND o.is_default AND (o.created_at, o.id) < (a.created_at, a.id));
UPDATE public.user_addresses a SET is_default = true
WHERE a.id IN (
  SELECT DISTINCT ON (user_id) id FROM public.user_addresses
  WHERE user_id NOT IN (SELECT user_id FROM public.user_addresses WHERE is_default)
  ORDER BY user_id, created_at, id);
CREATE UNIQUE INDEX IF NOT EXISTS user_addresses_one_default_uidx ON public.user_addresses (user_id) WHERE is_default;

-- ---------- Direcciones de usuario ----------
CREATE OR REPLACE FUNCTION public.user_addresses_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Borrar la cuenta (delete_my_account o la cascada de auth.users) no se bloquea.
    IF coalesce(current_setting('coco.business_admin', true), '') = 'on'
       OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = OLD.user_id)
       OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
      RETURN OLD;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.user_addresses WHERE user_id = OLD.user_id AND id <> OLD.id) THEN
      RAISE EXCEPTION 'Necesitas al menos una dirección. Agrega otra antes de eliminar esta';
    END IF;
    IF OLD.is_default THEN
      RAISE EXCEPTION 'No puedes eliminar tu dirección predeterminada. Primero marca otra como predeterminada';
    END IF;
    RETURN OLD;
  END IF;

  NEW.municipality_key := public.municipality_key(NEW.address_parts);
  IF NEW.municipality_key IS NULL THEN
    RAISE EXCEPTION 'Elige el estado y el municipio de la dirección';
  END IF;
  IF TG_OP = 'INSERT' THEN
    -- La primera dirección es la predeterminada; las demás no (se cambia con set_default_address).
    NEW.is_default := NOT EXISTS (SELECT 1 FROM public.user_addresses WHERE user_id = NEW.user_id);
  ELSIF NEW.is_default IS DISTINCT FROM OLD.is_default
        AND coalesce(current_setting('coco.address_default', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Para cambiar la dirección predeterminada usa «Usar como predeterminada»';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS user_addresses_guard ON public.user_addresses;
CREATE TRIGGER user_addresses_guard BEFORE INSERT OR UPDATE OR DELETE ON public.user_addresses
  FOR EACH ROW EXECUTE FUNCTION public.user_addresses_guard();

CREATE OR REPLACE FUNCTION public.set_default_address(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_addresses WHERE id = p_id AND user_id = uid) THEN
    RAISE EXCEPTION 'Esa dirección no existe';
  END IF;
  PERFORM set_config('coco.address_default', 'on', true);
  UPDATE public.user_addresses SET is_default = false WHERE user_id = uid AND is_default AND id <> p_id;
  UPDATE public.user_addresses SET is_default = true WHERE id = p_id AND NOT is_default;
  PERFORM set_config('coco.address_default', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.set_default_address(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_default_address(uuid) TO authenticated;

-- Municipio de la dirección predeterminada de un usuario (NULL si no tiene).
CREATE OR REPLACE FUNCTION public.user_scope_key(p_user uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT municipality_key FROM public.user_addresses WHERE user_id = p_user AND is_default $$;
REVOKE ALL ON FUNCTION public.user_scope_key(uuid) FROM PUBLIC, anon, authenticated;

-- La del usuario de la sesión (la usa la política de lectura de negocios; no expone la de otros).
CREATE OR REPLACE FUNCTION public.my_scope_key() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT public.user_scope_key(auth.uid()) $$;
REVOKE ALL ON FUNCTION public.my_scope_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_scope_key() TO authenticated;

-- ---------- Alcance del negocio ----------
CREATE TABLE IF NOT EXISTS public.business_coverage (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  municipality_key text NOT NULL REFERENCES public.mx_municipalities(key),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, municipality_key)
);
CREATE INDEX IF NOT EXISTS business_coverage_key_idx ON public.business_coverage (municipality_key);
ALTER TABLE public.business_coverage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS business_coverage_select ON public.business_coverage;
CREATE POLICY business_coverage_select ON public.business_coverage FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS business_coverage_insert ON public.business_coverage;
CREATE POLICY business_coverage_insert ON public.business_coverage FOR INSERT TO authenticated
  WITH CHECK (public.is_business_owner(business_id) OR public.is_admin());
DROP POLICY IF EXISTS business_coverage_delete ON public.business_coverage;
CREATE POLICY business_coverage_delete ON public.business_coverage FOR DELETE TO authenticated
  USING (public.is_business_owner(business_id) OR public.is_admin());

CREATE OR REPLACE FUNCTION public.business_coverage_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF coalesce(current_setting('coco.business_admin', true), '') <> 'on' AND EXISTS (
    SELECT 1 FROM public.businesses WHERE id = OLD.business_id AND municipality_key = OLD.municipality_key
  ) THEN
    RAISE EXCEPTION 'No puedes quitar el municipio donde está tu negocio';
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS business_coverage_guard ON public.business_coverage;
CREATE TRIGGER business_coverage_guard BEFORE DELETE ON public.business_coverage
  FOR EACH ROW EXECUTE FUNCTION public.business_coverage_guard();

-- El municipio del negocio se calcula de su dirección (la app no lo manda) y entra solo a su alcance.
CREATE OR REPLACE FUNCTION public.businesses_set_municipality() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  NEW.municipality_key := public.municipality_key(NEW.address_parts);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS businesses_set_municipality ON public.businesses;
CREATE TRIGGER businesses_set_municipality BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_set_municipality();

CREATE OR REPLACE FUNCTION public.businesses_own_coverage() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.municipality_key IS NOT NULL THEN
    INSERT INTO public.business_coverage (business_id, municipality_key)
    VALUES (NEW.id, NEW.municipality_key) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS businesses_own_coverage ON public.businesses;
-- (UPDATE OF address_parts: un trigger por columna mira la lista SET, no lo que cambie un trigger BEFORE.)
CREATE TRIGGER businesses_own_coverage AFTER INSERT OR UPDATE OF address_parts ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_own_coverage();

INSERT INTO public.business_coverage (business_id, municipality_key)
SELECT id, municipality_key FROM public.businesses WHERE municipality_key IS NOT NULL
ON CONFLICT DO NOTHING;

-- ¿El negocio (con dirección propia) atiende ese municipio?
CREATE OR REPLACE FUNCTION public.business_serves(p_business uuid, p_key text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT p_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.business_coverage c JOIN public.businesses b ON b.id = c.business_id
    WHERE c.business_id = p_business AND c.municipality_key = p_key AND b.municipality_key IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.business_serves(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_serves(uuid, text) TO authenticated;

-- ---------- Lectura de negocios ----------
DROP POLICY IF EXISTS businesses_select ON public.businesses;
CREATE POLICY businesses_select ON public.businesses FOR SELECT
  USING (
    auth.uid() = "ownerId"
    OR public.is_admin()
    OR public.can_read_business(id)
    OR (status = 'active' AND auth.uid() IS NOT NULL AND public.business_serves(id, public.my_scope_key()))
  );

-- Directorio del cliente: activos, con catálogo y que atienden el municipio de su dirección predeterminada.
CREATE OR REPLACE FUNCTION public.client_directory() RETURNS SETOF public.businesses
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT b.* FROM public.businesses b
  WHERE b.status = 'active'
    AND public.business_serves(b.id, public.user_scope_key(auth.uid()))
    AND b.id IN (SELECT public.business_ids_with_catalog())
  ORDER BY b."isOpen" DESC, b.name
$$;
REVOKE ALL ON FUNCTION public.client_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_directory() TO authenticated;

-- ---------- Validación al crear pedidos ----------
CREATE OR REPLACE FUNCTION public.orders_scope_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  client uuid := coalesce(NEW.client_id, auth.uid());
  addr record;
  key text;
BEGIN
  -- Inserciones del sistema (sin sesión de usuario) y del administrador no se limitan.
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.business_id IS NULL OR NEW.fulfillment = 'delivery' THEN
    SELECT address, municipality_key INTO addr FROM public.user_addresses
    WHERE id = NEW.address_id AND user_id = client;
    IF NOT FOUND OR addr.municipality_key IS NULL THEN
      RAISE EXCEPTION 'Elige una de tus direcciones guardadas (con estado y municipio) para la entrega';
    END IF;
    -- El texto que ven negocio y repartidor sale de la dirección guardada, no de lo que mande la app.
    NEW.delivery_address_text := addr.address;
    IF NEW.business_id IS NOT NULL AND NOT public.business_serves(NEW.business_id, addr.municipality_key) THEN
      RAISE EXCEPTION 'Este negocio no entrega en %. Elige otra dirección o un negocio de tu municipio',
        split_part(addr.municipality_key, '|', 2);
    END IF;
    RETURN NEW;
  END IF;

  -- Recoger en tienda y citas: cuenta el municipio de la dirección predeterminada del cliente.
  key := public.user_scope_key(client);
  IF key IS NULL THEN
    RAISE EXCEPTION 'Registra tu dirección (estado y municipio) para poder pedir';
  END IF;
  IF NOT public.business_serves(NEW.business_id, key) THEN
    RAISE EXCEPTION 'Este negocio no atiende tu municipio (%)', split_part(key, '|', 2);
  END IF;
  RETURN NEW;
END $$;

-- Se llama "orders_scope_check" para correr después de orders_fill_client (los BEFORE corren por nombre).
DROP TRIGGER IF EXISTS orders_scope_check ON public.orders;
CREATE TRIGGER orders_scope_check BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_scope_check();

-- ---------- Mandados: la entrega es una dirección guardada ----------
DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid);

CREATE OR REPLACE FUNCTION public.create_errand(p_type text, p_description text, p_pickup_address text, p_pickup_location jsonb, p_delivery_address text, p_delivery_location jsonb, p_payment text, p_advance numeric, p_fee numeric, p_min_vehicle text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid, p_delivery_address_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  new_id uuid;
  min_fee numeric;
  payment text := p_payment;
  min_vehicle text := p_min_vehicle;
  freight_id text;
  freight_rank integer;
BEGIN
  -- Reintento de la misma solicitud (p. ej. tras una red lenta): devuelve el mandado ya creado en vez de duplicarlo.
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO new_id FROM public.orders WHERE client_id = auth.uid() AND request_id = p_request_id;
    IF FOUND THEN
      RETURN new_id;
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND public.has_role(id, 'client') AND status <> 'suspended') THEN
    RAISE EXCEPTION 'Solo un cliente puede pedir un mandado';
  END IF;
  IF p_type NOT IN ('simple', 'with_wait', 'document', 'freight') THEN
    RAISE EXCEPTION 'Tipo de mandado no válido';
  END IF;
  IF p_type = 'freight' THEN
    -- El vehiculo minimo de un flete es el de menor capacidad que el administrador marco para cargas.
    SELECT id, rank INTO freight_id, freight_rank FROM public.vehicle_types
    WHERE allows_freight AND active ORDER BY rank LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Los fletes no están disponibles por ahora';
    END IF;
    min_vehicle := coalesce(min_vehicle, freight_id);
    IF public.vehicle_rank(min_vehicle) < freight_rank THEN
      RAISE EXCEPTION 'Un flete necesita un vehículo de carga';
    END IF;
  END IF;
  IF min_vehicle IS NOT NULL AND public.vehicle_rank(min_vehicle) = 0 THEN
    RAISE EXCEPTION 'Vehículo no válido';
  END IF;
  IF p_description IS NULL OR char_length(btrim(p_description)) < 3 OR char_length(p_description) > 500 THEN
    RAISE EXCEPTION 'Describe el mandado (de 3 a 500 caracteres)';
  END IF;
  IF coalesce(btrim(p_pickup_address), '') = '' OR coalesce(btrim(p_delivery_address), '') = '' THEN
    RAISE EXCEPTION 'Indica dónde se hace el mandado y dónde se entrega';
  END IF;
  IF p_advance IS NULL OR p_advance < 0 THEN
    RAISE EXCEPTION 'El dinero del mandado no es válido';
  END IF;
  IF p_advance > public.platform_setting('errand_max_advance') THEN
    RAISE EXCEPTION 'El dinero a adelantar no puede pasar de $%',
      to_char(public.platform_setting('errand_max_advance'), 'FM999990.00');
  END IF;
  IF p_advance = 0 THEN
    payment := 'driver_advances'; -- sin dinero de por medio no hay nada que recoger
  ELSIF payment NOT IN ('driver_advances', 'driver_picks_up') THEN
    RAISE EXCEPTION 'Elige cómo se maneja el dinero';
  END IF;
  min_fee := public.platform_setting('errand_min_fee_' || p_type);
  IF p_fee IS NULL OR p_fee < min_fee THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%', to_char(min_fee, 'FM999990.00');
  END IF;
  IF (
    SELECT count(*) FROM public.orders
    WHERE client_id = auth.uid() AND kind = 'errand' AND status IN ('accepted', 'assigned', 'in_transit')
  ) >= public.platform_setting('errand_max_open_per_client') THEN
    RAISE EXCEPTION 'Ya tienes demasiados mandados abiertos';
  END IF;

  -- orders_scope_check valida que p_delivery_address_id sea una dirección propia con municipio.
  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, delivery_address_text, delivery_location, address_id,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle, request_id
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb),
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb), p_delivery_address_id,
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle, p_request_id
  ) RETURNING id INTO new_id;

  PERFORM public.offer_to_independents(new_id);
  RETURN new_id;
EXCEPTION WHEN unique_violation THEN
  IF p_request_id IS NOT NULL THEN
    SELECT id INTO new_id FROM public.orders WHERE client_id = auth.uid() AND request_id = p_request_id;
    IF FOUND THEN
      RETURN new_id;
    END IF;
  END IF;
  RAISE;
END $function$;

REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid) TO authenticated, service_role;

-- ---------- Datos de prueba ----------
-- Cuentas de prueba (@coco.test, salvo admin y las creadas al vuelo con "+") sin dirección: una "Casa" en Tuxpan, Nayarit.
INSERT INTO public.user_addresses (user_id, name, address, address_parts, location, is_default)
SELECT u.id, 'Casa',
       'Calle Prueba #' || (100 + row_number() OVER (ORDER BY u.email)) || ', Tuxpan Centro, CP 63200, Tuxpan, Nayarit',
       jsonb_build_object('country', 'México', 'state', 'Nayarit', 'municipality', 'Tuxpan', 'locality', 'Tuxpan Centro',
                          'street', 'Calle Prueba', 'extNumber', (100 + row_number() OVER (ORDER BY u.email))::text,
                          'intNumber', '', 'postalCode', '63200', 'notes', ''),
       '{"lat":0,"lng":0}'::jsonb, true
FROM public.users u
WHERE u.email LIKE '%@coco.test' AND u.email NOT LIKE '%+%' AND u.email <> 'admin@coco.test'
  AND NOT EXISTS (SELECT 1 FROM public.user_addresses a WHERE a.user_id = u.id);

-- Negocios QA de otros municipios (CDMX y Mazatlán): también atienden Tuxpan para que sus casos sigan probándose.
INSERT INTO public.business_coverage (business_id, municipality_key)
SELECT id, 'Nayarit|Tuxpan' FROM public.businesses
WHERE municipality_key IS DISTINCT FROM 'Nayarit|Tuxpan' AND name LIKE 'QA\_%'
ON CONFLICT DO NOTHING;

-- L-54: la taquería tenía la misma calle y número que la casa de una clienta de prueba; se le da su propia dirección.
UPDATE public.businesses
SET address = 'Calle Mina #21, Tuxpan Centro, CP 63200, Tuxpan, Nayarit',
    address_parts = jsonb_build_object('country', 'México', 'state', 'Nayarit', 'municipality', 'Tuxpan',
      'locality', 'Tuxpan Centro', 'street', 'Calle Mina', 'extNumber', '21', 'intNumber', '',
      'postalCode', '63200', 'notes', '')
WHERE name = 'Taquería El Trompo Loco' AND address = 'Calle Hidalgo #124, Tuxpan Centro, CP 63200, Tuxpan, Nayarit';

NOTIFY pgrst, 'reload schema';
