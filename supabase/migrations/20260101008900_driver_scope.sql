-- Alcance por municipio 2/4: el repartidor elige los municipios donde ACEPTA trabajar.
--
--  * driver_coverage: municipios (clave "Estado|Municipio") de cada repartidor. Al registrar su primera dirección
--    entra el municipio de esa dirección; luego él agrega o quita (puede quedarse sin ninguno: no recibe ofertas).
--  * orders.pickup_municipality_key / delivery_municipality_key: ruta del pedido, fijada al crearlo.
--    Pedido de negocio: recoge en el municipio del negocio. Mandado/flete: el cliente declara el municipio de
--    origen (create_errand p_pickup_municipality). Entrega: municipio de la dirección guardada (address_id).
--  * driver_covers_order: un independiente solo recibe/acepta/contraoferta un pedido si su alcance incluye el
--    municipio de recogida Y el de entrega. Los repartidores PROPIOS (activos) del negocio del pedido están exentos.
--  * Si nadie califica, el negocio recibe un aviso claro (no_independent_reason).
--  * Agregar un municipio le ofrece los pedidos abiertos que ahora cubre; quitarlo le retira las ofertas que ya no.
--
-- Reversible: borrar driver_coverage, sus triggers y las funciones nuevas, las dos columnas de orders, y restaurar
-- offer_to_independents / offer_open_orders_to_driver / accept_independent_order (6700/8300), driver_counteroffer
-- (3100), offer_order_to_independents (8300), orders_auto_assign, orders_scope_check y create_errand (8800).

-- ---------- Alcance del repartidor ----------
CREATE TABLE IF NOT EXISTS public.driver_coverage (
  driver_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  municipality_key text NOT NULL REFERENCES public.mx_municipalities(key),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (driver_id, municipality_key)
);
CREATE INDEX IF NOT EXISTS driver_coverage_key_idx ON public.driver_coverage (municipality_key);
ALTER TABLE public.driver_coverage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS driver_coverage_select ON public.driver_coverage;
CREATE POLICY driver_coverage_select ON public.driver_coverage FOR SELECT TO authenticated
  USING (driver_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS driver_coverage_insert ON public.driver_coverage;
CREATE POLICY driver_coverage_insert ON public.driver_coverage FOR INSERT TO authenticated
  WITH CHECK ((driver_id = auth.uid() AND public.is_driver()) OR public.is_admin());
DROP POLICY IF EXISTS driver_coverage_delete ON public.driver_coverage;
CREATE POLICY driver_coverage_delete ON public.driver_coverage FOR DELETE TO authenticated
  USING (driver_id = auth.uid() OR public.is_admin());

-- ---------- Ruta del pedido ----------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pickup_municipality_key text REFERENCES public.mx_municipalities(key);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivery_municipality_key text REFERENCES public.mx_municipalities(key);

UPDATE public.orders o SET pickup_municipality_key = b.municipality_key
FROM public.businesses b WHERE b.id = o.business_id AND o.pickup_municipality_key IS NULL;
UPDATE public.orders o SET delivery_municipality_key = a.municipality_key
FROM public.user_addresses a WHERE a.id = o.address_id AND o.delivery_municipality_key IS NULL;
-- Mandados ya creados no declararon origen: se toma el municipio de entrega.
UPDATE public.orders SET pickup_municipality_key = delivery_municipality_key
WHERE business_id IS NULL AND pickup_municipality_key IS NULL;

-- ¿El repartidor puede tomar este pedido como independiente? (propio activo del negocio: siempre)
CREATE OR REPLACE FUNCTION public.driver_covers_order(p_driver uuid, p_order uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = p_order AND (
      (o.business_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.business_drivers bd
        WHERE bd.business_id = o.business_id AND bd.driver_id = p_driver AND bd.status = 'active'))
      OR (EXISTS (SELECT 1 FROM public.driver_coverage c
                  WHERE c.driver_id = p_driver AND c.municipality_key = o.pickup_municipality_key)
          AND EXISTS (SELECT 1 FROM public.driver_coverage c
                      WHERE c.driver_id = p_driver AND c.municipality_key = o.delivery_municipality_key))
    ))
$$;
REVOKE ALL ON FUNCTION public.driver_covers_order(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- "Tuxpan" o "Tuxpan y Tepic" (para mensajes).
CREATE OR REPLACE FUNCTION public.order_route_text(p_order uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN o.pickup_municipality_key = o.delivery_municipality_key
    THEN split_part(o.pickup_municipality_key, '|', 2)
    ELSE coalesce(split_part(o.pickup_municipality_key, '|', 2), '?') || ' y '
         || coalesce(split_part(o.delivery_municipality_key, '|', 2), '?') END
  FROM public.orders o WHERE o.id = p_order
$$;
REVOKE ALL ON FUNCTION public.order_route_text(uuid) FROM PUBLIC, anon, authenticated;

-- Por qué un pedido se quedó sin ofertas.
CREATE OR REPLACE FUNCTION public.no_independent_reason(p_order uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.available_independents() d WHERE NOT public.driver_covers_order(d, p_order))
    THEN 'Ningún repartidor independiente disponible trabaja en ' || public.order_route_text(p_order) || ' por ahora'
    ELSE 'No hay repartidores independientes disponibles' END
$$;
REVOKE ALL ON FUNCTION public.no_independent_reason(uuid) FROM PUBLIC, anon, authenticated;

-- Retira las ofertas (y contraofertas pendientes) que el repartidor ya no cubre.
CREATE OR REPLACE FUNCTION public.expire_uncovered_offers(p_driver uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.order_offers f SET expires_at = now()
  FROM public.orders o
  WHERE o.id = f.order_id AND f.driver_id = p_driver AND f.expires_at > now() AND o.driver_id IS NULL
    AND NOT public.driver_covers_order(p_driver, o.id);
  UPDATE public.order_counteroffers c SET status = 'withdrawn'
  WHERE c.driver_id = p_driver AND c.status = 'pending' AND NOT public.driver_covers_order(p_driver, c.order_id);
$$;
REVOKE ALL ON FUNCTION public.expire_uncovered_offers(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.driver_coverage_changed() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.offer_open_orders_to_driver(NEW.driver_id);
  ELSIF EXISTS (SELECT 1 FROM public.users WHERE id = OLD.driver_id) THEN
    PERFORM public.expire_uncovered_offers(OLD.driver_id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS driver_coverage_changed ON public.driver_coverage;
CREATE TRIGGER driver_coverage_changed AFTER INSERT OR DELETE ON public.driver_coverage
  FOR EACH ROW EXECUTE FUNCTION public.driver_coverage_changed();

-- Primera dirección de un repartidor: su municipio entra a su alcance.
CREATE OR REPLACE FUNCTION public.user_addresses_driver_coverage() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_default AND NEW.municipality_key IS NOT NULL AND public.has_role(NEW.user_id, 'driver')
     AND NOT EXISTS (SELECT 1 FROM public.driver_coverage WHERE driver_id = NEW.user_id) THEN
    INSERT INTO public.driver_coverage (driver_id, municipality_key) VALUES (NEW.user_id, NEW.municipality_key)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS user_addresses_driver_coverage ON public.user_addresses;
CREATE TRIGGER user_addresses_driver_coverage AFTER INSERT ON public.user_addresses
  FOR EACH ROW EXECUTE FUNCTION public.user_addresses_driver_coverage();

-- ---------- Ofertas ----------
CREATE OR REPLACE FUNCTION public.offer_to_independents(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  new_ids uuid[];
BEGIN
  SELECT o.kind, o.errand_type, o.min_vehicle, o.delivery_cost, o.driver_fee, o.expires_at, b.name AS business_name,
         b.delivery_mode, b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id AND o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery';
  IF NOT FOUND OR ord.delivery_mode = 'own' THEN
    RETURN 0;
  END IF;

  WITH inserted AS (
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT p_order_id, d,
           CASE WHEN ord.kind = 'errand' THEN ord.expires_at ELSE now() + public.offer_ttl() END
    FROM public.available_independents() AS d
    WHERE public.driver_vehicle_ok(d, ord.min_vehicle)
      AND d IS DISTINCT FROM ord.owner_id
      AND public.driver_covers_order(d, p_order_id)
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now()
    RETURNING driver_id
  )
  SELECT array_agg(driver_id) INTO new_ids FROM inserted;

  IF new_ids IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM public.send_push(
    new_ids,
    CASE WHEN ord.kind = 'errand' THEN 'Mandado disponible' ELSE 'Pedido disponible' END,
    CASE WHEN ord.kind = 'errand'
      THEN public.errand_type_label(ord.errand_type) || ' · Tarifa $' || to_char(ord.delivery_cost, 'FM999990.00')
      ELSE ord.business_name || ' · Tu parte $' || to_char(ord.driver_fee, 'FM999990.00') END,
    jsonb_build_object('type', 'order_offer', 'orderId', p_order_id)
  );
  RETURN cardinality(new_ids);
END $function$;

CREATE OR REPLACE FUNCTION public.offer_open_orders_to_driver(p_driver_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_driver_id IN (SELECT public.available_independents()) THEN
    INSERT INTO public.order_offers AS oo (order_id, driver_id, expires_at)
    SELECT o.id, p_driver_id,
           CASE WHEN o.kind = 'errand' THEN o.expires_at ELSE now() + public.offer_ttl() END
    FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
    WHERE o.status = 'accepted' AND o.driver_id IS NULL AND o.fulfillment = 'delivery'
      AND public.driver_vehicle_ok(p_driver_id, o.min_vehicle)
      AND p_driver_id IS DISTINCT FROM b."ownerId"
      AND public.driver_covers_order(p_driver_id, o.id)
      AND (
        -- Un mandado se le ofrece a todo independiente en linea (que lo cubra) mientras siga abierto.
        (o.kind = 'errand' AND o.expires_at > now())
        OR b."autoAssignIndependents"
        OR EXISTS (SELECT 1 FROM public.order_offers f WHERE f.order_id = o.id)
      )
    ON CONFLICT (order_id, driver_id) DO UPDATE
      SET expires_at = EXCLUDED.expires_at, offered_at = now(), closed_at = NULL
      WHERE oo.expires_at <= now();
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.offer_order_to_independents(p_order_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  total integer;
BEGIN
  SELECT business_id, status, driver_id INTO ord FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF NOT public.has_business_permission(ord.business_id, 'orders_assign') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya no está esperando repartidor';
  END IF;

  PERFORM public.offer_to_independents(p_order_id);
  SELECT count(*) INTO total FROM public.order_offers
  WHERE order_id = p_order_id AND expires_at > now();
  IF total = 0 THEN
    RAISE EXCEPTION '%', public.no_independent_reason(p_order_id);
  END IF;
  RETURN total;
END $function$;

CREATE OR REPLACE FUNCTION public.orders_auto_assign()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  biz record;
  chosen uuid;
  offered integer := 0;
BEGIN
  IF NEW.fulfillment <> 'delivery' THEN
    RETURN NEW; -- recoger en tienda o servicio: no hay repartidor
  END IF;
  SELECT "ownerId", "autoAssignDrivers", "autoAssignIndependents" INTO biz
  FROM public.businesses WHERE id = NEW.business_id;
  IF NOT FOUND OR NOT (biz."autoAssignDrivers" OR biz."autoAssignIndependents") THEN
    RETURN NEW;
  END IF;

  IF biz."autoAssignDrivers" THEN
    chosen := public.pick_auto_driver(NEW.business_id);
    IF chosen IS NOT NULL THEN
      UPDATE public.orders
      SET status = 'assigned', driver_id = chosen, driver_type = 'business'
      WHERE id = NEW.id AND status = 'accepted';
      RETURN NEW;
    END IF;
  END IF;

  IF biz."autoAssignIndependents" THEN
    offered := public.offer_to_independents(NEW.id);
  END IF;

  IF offered = 0 THEN
    PERFORM public.send_push(
      public.business_notify_targets(NEW.business_id, 'drivers'),
      'Sin repartidor disponible',
      CASE WHEN biz."autoAssignIndependents"
        THEN public.no_independent_reason(NEW.id)
             || '. Se le ofrecerá al que se conecte; también puedes asignarlo a uno de tus repartidores'
        ELSE 'El pedido quedó visible para repartidores independientes' END,
      jsonb_build_object('type', 'no_driver', 'orderId', NEW.id)
    );
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.accept_independent_order(p_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT o.business_id, o.kind, o.min_vehicle, o.status, o.driver_id, coalesce(b."ownerId", o.client_id) AS notify_id, b."ownerId" AS owner_id INTO ord
  FROM public.orders o LEFT JOIN public.businesses b ON b.id = o.business_id
  WHERE o.id = p_order_id FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF ord.owner_id = auth.uid() THEN
    RAISE EXCEPTION 'No puedes tomar como independiente un pedido de tu propio negocio: asígnalo a un repartidor del negocio';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN
    RAISE EXCEPTION 'Este pedido requiere un vehículo más grande que el que tienes en uso';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Este pedido no se te ofreció';
  END IF;
  IF NOT public.driver_covers_order(auth.uid(), p_order_id) THEN
    RAISE EXCEPTION 'Este pedido está fuera de los municipios donde trabajas (%)', public.order_route_text(p_order_id);
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El pedido ya fue tomado o ya no está disponible';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers
    WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'La oferta venció';
  END IF;

  UPDATE public.orders
  SET status = 'assigned', driver_id = auth.uid(), driver_type = 'independent'
  WHERE id = p_order_id;

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    public.business_notify_targets(ord.business_id, 'drivers', ord.notify_id),
    CASE WHEN ord.kind = 'errand' THEN 'Tu mandado fue tomado' ELSE 'Repartidor asignado' END,
    driver_name || ' tomó ' || CASE WHEN ord.kind = 'errand' THEN 'tu mandado' ELSE 'el pedido' END,
    jsonb_build_object('type', 'order_taken', 'orderId', p_order_id)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.driver_counteroffer(p_order_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  driver_name text;
BEGIN
  PERFORM public.driver_assert_can_take_order();

  SELECT kind, errand_type, min_vehicle, status, driver_id, delivery_cost, client_id INTO ord
  FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR ord.kind <> 'errand' THEN
    RAISE EXCEPTION 'Mandado no encontrado';
  END IF;
  IF NOT public.driver_vehicle_ok(auth.uid(), ord.min_vehicle) THEN
    RAISE EXCEPTION 'Este mandado requiere un vehículo más grande que el que tienes en uso';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.order_offers WHERE order_id = p_order_id AND driver_id = auth.uid() AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Este mandado no se te ofreció o la oferta venció';
  END IF;
  IF NOT public.driver_covers_order(auth.uid(), p_order_id) THEN
    RAISE EXCEPTION 'Este mandado está fuera de los municipios donde trabajas (%)', public.order_route_text(p_order_id);
  END IF;
  IF ord.status <> 'accepted' OR ord.driver_id IS NOT NULL THEN
    RAISE EXCEPTION 'El mandado ya fue tomado o ya no está disponible';
  END IF;
  IF p_amount IS NULL OR p_amount < public.platform_setting('errand_min_fee_' || ord.errand_type) THEN
    RAISE EXCEPTION 'La tarifa mínima de este mandado es $%',
      to_char(public.platform_setting('errand_min_fee_' || ord.errand_type), 'FM999990.00');
  END IF;
  IF p_amount = ord.delivery_cost THEN
    RAISE EXCEPTION 'Es la misma tarifa que propone el cliente: acepta el mandado';
  END IF;

  UPDATE public.order_counteroffers SET status = 'withdrawn'
  WHERE order_id = p_order_id AND driver_id = auth.uid() AND status = 'pending';
  INSERT INTO public.order_counteroffers (order_id, driver_id, amount, expires_at)
  VALUES (p_order_id, auth.uid(), p_amount, now() + public.errand_counter_ttl());

  SELECT coalesce(name, 'Un repartidor') INTO driver_name FROM public.users WHERE id = auth.uid();
  PERFORM public.send_push(
    ARRAY[ord.client_id],
    'Contraoferta para tu mandado',
    driver_name || ' pide $' || to_char(p_amount, 'FM999990.00') || ' (propusiste $' || to_char(ord.delivery_cost, 'FM999990.00') || ')',
    jsonb_build_object('type', 'errand_counteroffer', 'orderId', p_order_id)
  );
END $function$;

-- ---------- Al crear pedidos: ruta + alcance del negocio (8800) ----------
CREATE OR REPLACE FUNCTION public.orders_scope_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  client uuid := coalesce(NEW.client_id, auth.uid());
  addr record;
  key text;
BEGIN
  -- Ruta para las ofertas a repartidores: el negocio recoge en su municipio (el de un mandado lo declara el
  -- cliente en create_errand) y se entrega en el municipio de la dirección guardada.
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
      RAISE EXCEPTION 'Este negocio no entrega en %. Elige otra dirección o un negocio de tu municipio',
        split_part(addr.municipality_key, '|', 2);
    END IF;
    IF NEW.business_id IS NULL AND NEW.pickup_municipality_key IS NULL THEN
      RAISE EXCEPTION 'Elige el estado y el municipio donde se hace el mandado';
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

-- ---------- Mandados: municipio de origen ----------
DROP FUNCTION IF EXISTS public.create_errand(text, text, text, jsonb, text, jsonb, text, numeric, numeric, text, uuid, uuid);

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
     OR NOT EXISTS (SELECT 1 FROM public.mx_municipalities WHERE key = p_pickup_municipality) THEN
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
-- Cada repartidor empieza con el municipio de su dirección predeterminada.
INSERT INTO public.driver_coverage (driver_id, municipality_key)
SELECT r.user_id, a.municipality_key
FROM public.user_roles r
JOIN public.user_addresses a ON a.user_id = r.user_id AND a.is_default AND a.municipality_key IS NOT NULL
WHERE r.role = 'driver' AND r.status = 'active'
ON CONFLICT DO NOTHING;

-- QA: los repartidores de prueba también cubren los municipios de los negocios QA_* (CDMX y Mazatlán), que
-- atienden Tuxpan, para que sus pedidos sigan llegando a ofertas.
INSERT INTO public.driver_coverage (driver_id, municipality_key)
SELECT DISTINCT r.user_id, b.municipality_key
FROM public.user_roles r
JOIN public.users u ON u.id = r.user_id
CROSS JOIN public.businesses b
WHERE r.role = 'driver' AND r.status = 'active' AND u.email LIKE '%@coco.test'
  AND b.name LIKE 'QA\_%' AND b.municipality_key IS NOT NULL
ON CONFLICT DO NOTHING;

-- Ofertas vivas que ya no cumplen la regla.
UPDATE public.order_offers f SET expires_at = now()
FROM public.orders o
WHERE o.id = f.order_id AND f.expires_at > now() AND o.driver_id IS NULL
  AND NOT public.driver_covers_order(f.driver_id, o.id);

NOTIFY pgrst, 'reload schema';
