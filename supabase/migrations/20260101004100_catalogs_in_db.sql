-- Giros de negocio, sus grupos y los tipos de vehiculo ahora viven en tablas que administra el
-- administrador (SQL Editor): las apps los leen y se pueden agregar, renombrar, reordenar,
-- mover de grupo u ocultar sin publicar una version nueva.
--
--   * business_category_groups / business_categories: titulos de grupo, giros y que modos de
--     atencion y lugar del servicio se sugieren al registrar un negocio de ese giro.
--   * vehicle_types: tipos de vehiculo con su capacidad (rank: un vehiculo con rank mayor puede
--     hacer lo que pide uno menor), si exige placa y si sirve para fletes.
--   * Un giro o tipo en uso no se borra (FK): se oculta con active = false y deja de ofrecerse
--     en los formularios, pero los registros existentes lo conservan.
--
-- Ejemplos (SQL Editor):
--   insert into business_categories (id, label, group_id, position, default_fulfillment_modes)
--     values ('optics', 'Óptica', 'shops', 70, '{delivery,pickup}');
--   update business_categories set group_id = 'services_appointments' where id = 'pets';
--   update business_categories set active = false where id = 'florist';
--   insert into vehicle_types (id, label, description, icon, rank, allows_freight)
--     values ('tricycle', 'Motocarro', 'Cargas pequeñas', 'car-outline', 3, false);

CREATE TABLE IF NOT EXISTS public.business_category_groups (
  id       text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,40}$'),
  title    text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
  position integer NOT NULL DEFAULT 0,
  active   boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.business_categories (
  id                        text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,40}$'),
  label                     text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 80),
  group_id                  text NOT NULL REFERENCES public.business_category_groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  position                  integer NOT NULL DEFAULT 0,
  active                    boolean NOT NULL DEFAULT true,
  default_fulfillment_modes text[] NOT NULL DEFAULT ARRAY['delivery', 'pickup']
    CHECK (cardinality(default_fulfillment_modes) > 0 AND default_fulfillment_modes <@ ARRAY['delivery', 'pickup', 'service']),
  default_service_places    text[] NOT NULL DEFAULT ARRAY['at_business']
    CHECK (cardinality(default_service_places) > 0 AND default_service_places <@ ARRAY['at_business', 'at_client'])
);

CREATE TABLE IF NOT EXISTS public.vehicle_types (
  id             text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  label          text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 40),
  description    text NOT NULL DEFAULT '' CHECK (char_length(description) <= 120),
  icon           text NOT NULL DEFAULT 'car-outline',
  rank           integer NOT NULL CHECK (rank > 0),
  requires_plate boolean NOT NULL DEFAULT true,
  allows_freight boolean NOT NULL DEFAULT false,
  active         boolean NOT NULL DEFAULT true
);

ALTER TABLE public.business_category_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS category_groups_select ON public.business_category_groups;
CREATE POLICY category_groups_select ON public.business_category_groups FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS categories_select ON public.business_categories;
CREATE POLICY categories_select ON public.business_categories FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS vehicle_types_select ON public.vehicle_types;
CREATE POLICY vehicle_types_select ON public.vehicle_types FOR SELECT TO authenticated USING (true);

INSERT INTO public.business_category_groups (id, title, position) VALUES
  ('food_drink',            'Comida y bebida',    10),
  ('shops',                 'Tiendas y productos', 20),
  ('services_appointments', 'Servicios con cita', 30),
  ('others',                'Otros',              90)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.business_categories (id, label, group_id, position, default_fulfillment_modes, default_service_places) VALUES
  ('food',         'Restaurante / Comida rápida',          'food_drink',            10, '{delivery,pickup}', '{at_business}'),
  ('cafe',         'Cafetería y postres',                  'food_drink',            20, '{delivery,pickup}', '{at_business}'),
  ('bakery',       'Panadería y pastelería',               'food_drink',            30, '{delivery,pickup}', '{at_business}'),
  ('grocery',      'Abarrotes / Supermercado',             'shops',                 10, '{delivery,pickup}', '{at_business}'),
  ('pharmacy',     'Farmacia',                             'shops',                 20, '{delivery,pickup}', '{at_business}'),
  ('retail',       'Tienda (ropa, regalos, electrónica…)', 'shops',                 30, '{delivery,pickup}', '{at_business}'),
  ('hardware',     'Ferretería y materiales',              'shops',                 40, '{delivery,pickup}', '{at_business}'),
  ('pets',         'Mascotas (alimento y accesorios)',     'shops',                 50, '{delivery,pickup}', '{at_business}'),
  ('florist',      'Florería y regalos',                   'shops',                 60, '{delivery,pickup}', '{at_business}'),
  ('beauty',       'Belleza y barbería',                   'services_appointments', 10, '{service}',         '{at_business}'),
  ('health',       'Salud y bienestar',                    'services_appointments', 20, '{service}',         '{at_business}'),
  ('repairs',      'Reparaciones y oficios a domicilio',   'services_appointments', 30, '{service}',         '{at_client}'),
  ('auto',         'Taller y lavado de autos',             'services_appointments', 40, '{service}',         '{at_business}'),
  ('professional', 'Asesoría y servicios profesionales',   'services_appointments', 50, '{service}',         '{at_business}'),
  ('education',    'Clases y capacitación',                'services_appointments', 60, '{service}',         '{at_business}'),
  ('services',     'Otros servicios con cita',             'services_appointments', 90, '{service}',         '{at_business}'),
  ('other',        'Otro negocio',                         'others',                10, '{delivery}',        '{at_business}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.vehicle_types (id, label, description, icon, rank, requires_plate, allows_freight) VALUES
  ('bicycle',    'Bicicleta', 'Entregas cortas y ligeras',                       'bicycle-outline',     1, false, false),
  ('motorcycle', 'Moto',      'Entregas y mandados rápidos',                     'speedometer-outline', 2, true,  false),
  ('car',        'Auto',      'Entregas, mandados y paquetes medianos',          'car-outline',         3, true,  false),
  ('pickup',     'Camioneta', 'Además, fletes ligeros y cargas voluminosas',     'car-sport-outline',   4, true,  true),
  ('van',        'Van',       'Fletes, mudanzas pequeñas y mucha carga',         'bus-outline',         5, true,  true),
  ('truck',      'Camión',    'Fletes y mudanzas grandes',                       'cube-outline',        6, true,  true)
ON CONFLICT (id) DO NOTHING;

-- Capacidad de un tipo (0 = no existe); la leen las funciones de ofertas y mandados.
CREATE OR REPLACE FUNCTION public.vehicle_rank(p_type text) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT coalesce((SELECT rank FROM public.vehicle_types WHERE id = p_type), 0) $$;

-- Los CHECK con listas fijas pasan a llaves foraneas a las tablas nuevas.
ALTER TABLE public.driver_vehicles DROP CONSTRAINT IF EXISTS driver_vehicles_type_check;
ALTER TABLE public.driver_vehicles DROP CONSTRAINT IF EXISTS driver_vehicles_plate_required;
ALTER TABLE public.driver_vehicles
  ADD CONSTRAINT driver_vehicles_type_fkey FOREIGN KEY (type) REFERENCES public.vehicle_types(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_min_vehicle_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_min_vehicle_fkey FOREIGN KEY (min_vehicle) REFERENCES public.vehicle_types(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_delivery_min_vehicle_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_delivery_min_vehicle_fkey FOREIGN KEY (delivery_min_vehicle) REFERENCES public.vehicle_types(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_category_check;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_category_fkey FOREIGN KEY (category) REFERENCES public.business_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.driver_save_vehicle(
  p_id uuid, p_type text, p_brand text, p_model text, p_color text, p_plate text, p_photo_url text
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  v_plate text := nullif(upper(btrim(coalesce(p_plate, ''))), '');
  vid uuid;
  was_active boolean;
  old_type text;
  needs_plate boolean;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede registrar vehículos';
  END IF;
  SELECT requires_plate INTO needs_plate FROM public.vehicle_types
  WHERE id = p_type AND (active OR p_id IS NOT NULL);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tipo de vehículo no válido';
  END IF;
  IF needs_plate AND v_plate IS NULL THEN
    RAISE EXCEPTION 'Indica la placa del vehículo';
  END IF;
  IF NOT needs_plate THEN
    v_plate := NULL;
  END IF;

  IF p_id IS NULL THEN
    IF (SELECT count(*) FROM public.driver_vehicles WHERE driver_id = auth.uid())
       >= public.platform_setting('driver_max_vehicles') THEN
      RAISE EXCEPTION 'Ya registraste el máximo de vehículos';
    END IF;
    INSERT INTO public.driver_vehicles (driver_id, type, brand, model, color, plate, photo_url, is_active)
    VALUES (
      auth.uid(), p_type, nullif(btrim(p_brand), ''), nullif(btrim(p_model), ''),
      nullif(btrim(p_color), ''), v_plate, p_photo_url,
      NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = auth.uid())
    ) RETURNING id INTO vid;
    RETURN vid;
  END IF;

  SELECT is_active, type INTO was_active, old_type
  FROM public.driver_vehicles WHERE id = p_id AND driver_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehículo no encontrado';
  END IF;
  IF was_active AND old_type <> p_type AND EXISTS (
    SELECT 1 FROM public.orders WHERE driver_id = auth.uid() AND status IN ('assigned', 'in_transit')
  ) THEN
    RAISE EXCEPTION 'Termina tus pedidos en curso antes de cambiar el tipo de vehículo';
  END IF;

  UPDATE public.driver_vehicles
  SET type = p_type, brand = nullif(btrim(p_brand), ''), model = nullif(btrim(p_model), ''),
      color = nullif(btrim(p_color), ''), plate = v_plate, photo_url = p_photo_url
  WHERE id = p_id;
  IF was_active THEN
    PERFORM public.offer_open_orders_to_driver(auth.uid());
  END IF;
  RETURN p_id;
END $$;;

CREATE OR REPLACE FUNCTION public.create_errand(
  p_type text,
  p_description text,
  p_pickup_address text,
  p_pickup_location jsonb,
  p_delivery_address text,
  p_delivery_location jsonb,
  p_payment text,
  p_advance numeric,
  p_fee numeric,
  p_min_vehicle text DEFAULT NULL
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  new_id uuid;
  min_fee numeric;
  payment text := p_payment;
  min_vehicle text := p_min_vehicle;
  freight_id text;
  freight_rank integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'client' AND status <> 'suspended') THEN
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

  INSERT INTO public.orders (
    client_id, kind, status, errand_type, errand_description,
    pickup_address, pickup_location, delivery_address_text, delivery_location,
    errand_payment, subtotal, delivery_cost, platform_fee, total, expires_at, min_vehicle
  ) VALUES (
    auth.uid(), 'errand', 'accepted', p_type, btrim(p_description),
    btrim(p_pickup_address), coalesce(p_pickup_location, '{"lat":0,"lng":0}'::jsonb),
    btrim(p_delivery_address), coalesce(p_delivery_location, '{"lat":0,"lng":0}'::jsonb),
    payment, p_advance, p_fee, 0, p_advance + p_fee,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int),
    min_vehicle
  ) RETURNING id INTO new_id;

  PERFORM public.offer_to_independents(new_id);
  RETURN new_id;
END $$;;


NOTIFY pgrst, 'reload schema';
