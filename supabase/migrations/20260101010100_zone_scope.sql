-- Zonas de reparto 2/2: la clave de alcance pasa de municipio a ZONA.
--
-- Una zona es la zona base de un municipio (su cabecera con todas sus colonias, clave "Estado|Municipio", igual que
-- antes) o una localidad foránea (lejos de la cabecera, ej. Coamiles en Tuxpan), con clave "Estado|Municipio|Localidad".
-- El catálogo está en public.mx_zones (migración 10000, generada con scripts/generate-inegi-localities.mjs).
--
--  * Las columnas se siguen llamando municipality_key (y municipality_fees.municipality_a/b, orders.*_municipality_key,
--    create_errand.p_pickup_municipality) para no tocar todo lo ya desplegado, pero ahora guardan la CLAVE DE ZONA y
--    apuntan a mx_zones(key). Cada zona es una unidad aparte: cubrir "Estado|Municipio" NO cubre sus localidades
--    foráneas; negocios y repartidores las agregan una por una. Las tarifas son por pareja de zonas (sin tarifa, sin
--    envío, como antes).
--  * La zona de una dirección la calcula la base (municipality_key(address_parts)): address_parts.zone con el nombre
--    de la localidad foránea ("" = zona base) o, si la dirección no trae `zone` (direcciones anteriores), la foránea
--    cuyo nombre coincide con la colonia. Un `zone` que no existe en el municipio se ignora (zona base).
--  * Datos: lo ya guardado conserva su zona base; solo cambian las direcciones cuya colonia es una localidad foránea.
--    Esos negocios entran además a su nueva zona; los clientes de una localidad foránea ven los negocios que la
--    atiendan (hasta que alguno la agregue no verán ninguno).
--
-- Reversible: municipality_key(jsonb) a la versión de 8800, llaves foráneas de vuelta a mx_municipalities(key) (las
-- claves de tres partes deben pasar antes a su municipio), funciones de abajo a sus versiones de 8800/8900/9000 y borrar
-- zone_label y zone_norm.

-- ---------- Clave de zona ----------
-- Compara nombres sin acentos, mayúsculas ni espacios de más.
CREATE OR REPLACE FUNCTION public.zone_norm(p_text text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT regexp_replace(translate(lower(btrim(p_text)), 'áéíóúüñ', 'aeiouun'), '\s+', ' ', 'g') $$;

-- "Coamiles" de Nayarit|Tuxpan|Coamiles; "Tuxpan" de la zona base Nayarit|Tuxpan (para mensajes).
CREATE OR REPLACE FUNCTION public.zone_label(p_key text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = ''
  AS $$ SELECT CASE WHEN split_part(p_key, '|', 3) <> '' THEN split_part(p_key, '|', 3) ELSE split_part(p_key, '|', 2) END $$;
GRANT EXECUTE ON FUNCTION public.zone_norm(text), public.zone_label(text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.municipality_key(p_parts jsonb) RETURNS text
  LANGUAGE sql STABLE SET search_path = ''
  AS $$
  SELECT coalesce(
    (SELECT z.key FROM public.mx_zones z
     WHERE z.municipality_key = m.key AND z.locality IS NOT NULL
       AND CASE WHEN p_parts ? 'zone' THEN z.locality = btrim(p_parts->>'zone')
                ELSE public.zone_norm(z.locality) = public.zone_norm(p_parts->>'locality') END
     LIMIT 1),
    m.key)
  FROM public.mx_municipalities m
  WHERE p_parts IS NOT NULL AND jsonb_typeof(p_parts) = 'object'
    AND m.state = btrim(p_parts->>'state') AND m.municipality = btrim(p_parts->>'municipality')
$$;
GRANT EXECUTE ON FUNCTION public.municipality_key(jsonb) TO anon, authenticated, service_role;

-- ---------- Las columnas apuntan a las zonas ----------
ALTER TABLE public.user_addresses DROP CONSTRAINT IF EXISTS user_addresses_municipality_key_fkey;
ALTER TABLE public.user_addresses ADD CONSTRAINT user_addresses_municipality_key_fkey
  FOREIGN KEY (municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_municipality_key_fkey;
ALTER TABLE public.businesses ADD CONSTRAINT businesses_municipality_key_fkey
  FOREIGN KEY (municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.business_coverage DROP CONSTRAINT IF EXISTS business_coverage_municipality_key_fkey;
ALTER TABLE public.business_coverage ADD CONSTRAINT business_coverage_municipality_key_fkey
  FOREIGN KEY (municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.driver_coverage DROP CONSTRAINT IF EXISTS driver_coverage_municipality_key_fkey;
ALTER TABLE public.driver_coverage ADD CONSTRAINT driver_coverage_municipality_key_fkey
  FOREIGN KEY (municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_pickup_municipality_key_fkey;
ALTER TABLE public.orders ADD CONSTRAINT orders_pickup_municipality_key_fkey
  FOREIGN KEY (pickup_municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_delivery_municipality_key_fkey;
ALTER TABLE public.orders ADD CONSTRAINT orders_delivery_municipality_key_fkey
  FOREIGN KEY (delivery_municipality_key) REFERENCES public.mx_zones(key);
ALTER TABLE public.municipality_fees DROP CONSTRAINT IF EXISTS municipality_fees_municipality_a_fkey;
ALTER TABLE public.municipality_fees ADD CONSTRAINT municipality_fees_municipality_a_fkey
  FOREIGN KEY (municipality_a) REFERENCES public.mx_zones(key);
ALTER TABLE public.municipality_fees DROP CONSTRAINT IF EXISTS municipality_fees_municipality_b_fkey;
ALTER TABLE public.municipality_fees ADD CONSTRAINT municipality_fees_municipality_b_fkey
  FOREIGN KEY (municipality_b) REFERENCES public.mx_zones(key);

-- ---------- Mensajes ----------
CREATE OR REPLACE FUNCTION public.business_coverage_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF coalesce(current_setting('coco.business_admin', true), '') <> 'on' AND EXISTS (
    SELECT 1 FROM public.businesses WHERE id = OLD.business_id AND municipality_key = OLD.municipality_key
  ) THEN
    RAISE EXCEPTION 'No puedes quitar la zona donde está tu negocio';
  END IF;
  RETURN OLD;
END $$;

-- "Tuxpan", "Coamiles" o "Tuxpan y Coamiles" (para mensajes).
CREATE OR REPLACE FUNCTION public.order_route_text(p_order uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN o.pickup_municipality_key = o.delivery_municipality_key
    THEN public.zone_label(o.pickup_municipality_key)
    ELSE coalesce(public.zone_label(o.pickup_municipality_key), '?') || ' y '
         || coalesce(public.zone_label(o.delivery_municipality_key), '?') END
  FROM public.orders o WHERE o.id = p_order
$$;
REVOKE ALL ON FUNCTION public.order_route_text(uuid) FROM PUBLIC, anon, authenticated;

-- ---------- Al crear pedidos: ruta + alcance del negocio (zona de entrega) ----------
CREATE OR REPLACE FUNCTION public.orders_scope_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  client uuid := coalesce(NEW.client_id, auth.uid());
  addr record;
  key text;
BEGIN
  -- Ruta para las ofertas a repartidores: el negocio recoge en su zona (la de un mandado la declara el
  -- cliente en create_errand) y se entrega en la zona de la dirección guardada.
  IF NEW.business_id IS NOT NULL THEN
    SELECT municipality_key INTO NEW.pickup_municipality_key FROM public.businesses WHERE id = NEW.business_id;
  END IF;
  NEW.delivery_municipality_key := NULL;
  IF NEW.address_id IS NOT NULL THEN
    SELECT municipality_key INTO NEW.delivery_municipality_key FROM public.user_addresses WHERE id = NEW.address_id;
  END IF;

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
      RAISE EXCEPTION 'Este negocio no entrega en %. Elige otra dirección o un negocio de tu zona',
        public.zone_label(addr.municipality_key);
    END IF;
    IF NEW.business_id IS NULL AND NEW.pickup_municipality_key IS NULL THEN
      RAISE EXCEPTION 'Elige el estado y el municipio donde se hace el mandado';
    END IF;
    RETURN NEW;
  END IF;

  -- Recoger en tienda y citas: cuenta la zona de la dirección predeterminada del cliente.
  key := public.user_scope_key(client);
  IF key IS NULL THEN
    RAISE EXCEPTION 'Registra tu dirección (estado y municipio) para poder pedir';
  END IF;
  IF NOT public.business_serves(NEW.business_id, key) THEN
    RAISE EXCEPTION 'Este negocio no atiende tu zona (%)', public.zone_label(key);
  END IF;
  RETURN NEW;
END $$;

-- ---------- Tarifas entre zonas ----------
-- Fija el recargo de una pareja de zonas (en cualquier orden) o lo quita con p_amount NULL.
CREATE OR REPLACE FUNCTION public.app_admin_set_municipality_fee(p_a text, p_b text, p_amount numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  a text := least(p_a, p_b);
  b text := greatest(p_a, p_b);
  old_amount numeric;
BEGIN
  PERFORM public.assert_admin();
  IF a IS NULL OR b IS NULL OR a = b THEN
    RAISE EXCEPTION 'Elige dos zonas distintas';
  END IF;
  IF (SELECT count(*) FROM public.mx_zones z WHERE z.key IN (a, b)) <> 2 THEN
    RAISE EXCEPTION 'Zona no válida';
  END IF;
  IF p_amount IS NOT NULL AND (p_amount < 0 OR p_amount > 1000) THEN
    RAISE EXCEPTION 'El recargo debe estar entre $0 y $1,000';
  END IF;

  SELECT f.amount INTO old_amount FROM public.municipality_fees f
  WHERE f.municipality_a = a AND f.municipality_b = b FOR UPDATE;

  IF p_amount IS NULL THEN
    DELETE FROM public.municipality_fees f WHERE f.municipality_a = a AND f.municipality_b = b;
  ELSE
    INSERT INTO public.municipality_fees AS f (municipality_a, municipality_b, amount, updated_at, updated_by)
    VALUES (a, b, round(p_amount, 2), now(), auth.uid())
    ON CONFLICT (municipality_a, municipality_b) DO UPDATE
      SET amount = EXCLUDED.amount, updated_at = now(), updated_by = auth.uid();
  END IF;

  PERFORM public.admin_log('municipality_fee', 'municipality_pair', a || ' ↔ ' || b,
    jsonb_build_object('from', old_amount, 'to', round(p_amount, 2)));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_municipality_fee(text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_municipality_fee(text, text, numeric) TO authenticated;

-- ---------- Mandados: zona de origen ----------
CREATE OR REPLACE FUNCTION public.create_errand(p_type text, p_description text, p_pickup_address text, p_pickup_location jsonb, p_delivery_address text, p_delivery_location jsonb, p_payment text, p_advance numeric, p_fee numeric, p_min_vehicle text DEFAULT NULL::text, p_request_id uuid DEFAULT NULL::uuid, p_delivery_address_id uuid DEFAULT NULL::uuid, p_pickup_municipality text DEFAULT NULL::text)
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
  IF p_pickup_municipality IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.mx_zones WHERE key = p_pickup_municipality) THEN
    RAISE EXCEPTION 'Elige el estado y el municipio donde se hace el mandado';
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

  -- orders_scope_check valida que p_delivery_address_id sea una dirección propia con municipio y fija la ruta.
  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, pickup_municipality_key, delivery_address_text, delivery_location, address_id,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle, request_id
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb), p_pickup_municipality,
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

REVOKE ALL ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid, text) TO authenticated, service_role;

-- ---------- Datos ----------
-- Direcciones cuya colonia es una localidad foránea pasan a su zona (los triggers recalculan la clave y, en los
-- negocios, agregan la zona nueva a su alcance). Lo demás conserva su zona base.
UPDATE public.user_addresses SET address_parts = address_parts
WHERE municipality_key IS DISTINCT FROM public.municipality_key(address_parts);
UPDATE public.businesses SET address_parts = address_parts
WHERE municipality_key IS DISTINCT FROM public.municipality_key(address_parts);

NOTIFY pgrst, 'reload schema';
