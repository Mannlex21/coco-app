-- ==========================================================
-- PEDIDOS FICTICIOS: Gran Taquería "El Trompo Loco"
-- Requiere: migraciones 20260101000400_orders_flow.sql y 20260101000500_order_expiry.sql aplicadas, y
-- dummy_data_taqueria.sql cargado (usa sus productos por nombre).
-- Re-ejecutable: borra y vuelve a crear los pedidos de los clientes ficticios.
-- Limpieza total: dummy_orders_cleanup.sql
--
-- Crea: 5 clientes y 2 repartidores ficticios (auth.users con correo @example.test,
-- sin contraseña usable) y 19 pedidos en todos los estados (incluye 2 "no aceptados": vencidos sin respuesta). El repartidor "propio"
-- se vincula en business_drivers (activo) para probar la asignación.
-- ==========================================================

DO $$
DECLARE
    v_business_id UUID;
    v_delivery_cost NUMERIC;
    v_location JSONB;

    -- IDs fijos de usuarios ficticios (para poder limpiarlos)
    v_clients UUID[] := ARRAY[
        'c0c00000-0000-4000-8000-000000000001',
        'c0c00000-0000-4000-8000-000000000002',
        'c0c00000-0000-4000-8000-000000000003',
        'c0c00000-0000-4000-8000-000000000004',
        'c0c00000-0000-4000-8000-000000000005'
    ]::UUID[];
    v_client_names TEXT[] := ARRAY['Ana Torres','Luis Ramírez','Sofía Hernández','Carlos Mendoza','Daniela Ríos'];
    v_client_phones TEXT[] := ARRAY['3231000001','3231000002','3231000003','3231000004','3231000005'];
    v_client_addresses TEXT[] := ARRAY[
        'Calle Hidalgo #124, Col. Centro',
        'Av. Juárez #56 int. 2, Col. Los Pinos',
        'Calle Morelos #310, Col. Las Palmas',
        'Privada Los Cedros #8, Col. Jardines',
        'Blvd. del Mar #702, Col. Costa Azul'
    ];

    v_own_driver UUID := 'd0d00000-0000-4000-8000-000000000001';
    v_ind_driver UUID := 'd0d00000-0000-4000-8000-000000000002';

    v_orders JSONB;
    v_o JSONB;
    v_it JSONB;
    v_mod JSONB;
    v_order_id UUID;
    v_product RECORD;
    v_client_idx INT;
    v_subtotal NUMERIC;
    v_mods_total NUMERIC;
    v_created TIMESTAMPTZ;
    v_status TEXT;
    v_driver UUID;
    v_driver_type TEXT;
    i INT;
BEGIN
    SELECT id, "deliveryCost", location INTO v_business_id, v_delivery_cost, v_location
    FROM public.businesses
    WHERE name = 'Gran Taquería "El Trompo Loco"'
    ORDER BY "createdAt" DESC LIMIT 1;

    IF v_business_id IS NULL THEN
        RAISE EXCEPTION 'No existe el negocio "Gran Taquería El Trompo Loco". Carga primero dummy_data_taqueria.sql';
    END IF;
    v_delivery_cost := COALESCE(v_delivery_cost, 20);
    IF v_location IS NULL OR (v_location->>'lat')::numeric = 0 THEN
        v_location := '{"lat": 21.9561, "lng": -105.2480}'::jsonb; -- Tuxpan, Nayarit
    END IF;

    -- 1. USUARIOS FICTICIOS (clientes + repartidores)
    FOR i IN 1..5 LOOP
        INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                                raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        VALUES ('00000000-0000-0000-0000-000000000000', v_clients[i], 'authenticated', 'authenticated',
                'cliente' || i || '@example.test', crypt(gen_random_uuid()::text, gen_salt('bf')), now(),
                '{"provider":"email","providers":["email"]}'::jsonb,
                jsonb_build_object('role', 'client', 'name', v_client_names[i]), now(), now())
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.users (id, email, name, phone, role)
        VALUES (v_clients[i], 'cliente' || i || '@example.test', v_client_names[i], v_client_phones[i], 'client')
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone;
    END LOOP;

    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
        ('00000000-0000-0000-0000-000000000000', v_own_driver, 'authenticated', 'authenticated',
         'repartidor.propio@example.test', crypt(gen_random_uuid()::text, gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         '{"role":"driver","name":"Miguel Ángel Prado"}'::jsonb, now(), now()),
        ('00000000-0000-0000-0000-000000000000', v_ind_driver, 'authenticated', 'authenticated',
         'repartidor.independiente@example.test', crypt(gen_random_uuid()::text, gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         '{"role":"driver","name":"Javier Soto"}'::jsonb, now(), now())
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.users (id, email, name, phone, role) VALUES
        (v_own_driver, 'repartidor.propio@example.test', 'Miguel Ángel Prado', '3232000001', 'driver'),
        (v_ind_driver, 'repartidor.independiente@example.test', 'Javier Soto', '3232000002', 'driver')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone;

    -- El repartidor propio queda registrado en el negocio (para asignarlo desde la app)
    INSERT INTO public.business_drivers (business_id, driver_id, status, accepted_at)
    VALUES (v_business_id, v_own_driver, 'active', now())
    ON CONFLICT DO NOTHING;

    -- 2. LIMPIAR PEDIDOS PREVIOS DE LOS CLIENTES FICTICIOS (order_items cae en cascada)
    DELETE FROM public.orders WHERE client_id = ANY (v_clients);

    -- 3. PEDIDOS: cliente (1-5), estado, minutos de antigüedad, repartidor, items
    v_orders := '[
      {"c":1,"s":"pending","ago":3,"exp":45,"notes":"Sin cebolla en los tacos, por favor.","items":[
         {"p":"Taco al Pastor","q":4,"m":[{"name":"Queso Oaxaca Fundido","price":15}]},
         {"p":"Agua de Horchata Grande (1L)","q":1}]},
      {"c":2,"s":"pending","ago":9,"exp":40,"items":[
         {"p":"Costra de Pastor","q":2},{"p":"Orden de Guacamole","q":1},
         {"p":"Coca-Cola de Vidrio 500ml","q":2}]},
      {"c":3,"s":"pending","ago":16,"exp":8,"notes":"Tocar el timbre, el portón está descompuesto.","items":[
         {"p":"Taco de Bistec (Asada)","q":6,"m":[{"name":"Doble porción de carne","price":20}]},
         {"p":"Frijoles Charros","q":1}]},

      {"c":4,"s":"accepted","ago":22,"items":[
         {"p":"Gringa Clásica","q":2},{"p":"Taco Campechano","q":3}]},
      {"c":5,"s":"accepted","ago":31,"notes":"Salsa aparte.","items":[
         {"p":"Volcán de Suadero","q":4},{"p":"Agua de Horchata Grande (1L)","q":1}]},

      {"c":1,"s":"assigned","ago":38,"driver":"own","items":[
         {"p":"Taco de Suadero","q":5,"m":[{"name":"Aguacate en rebanadas","price":12}]},
         {"p":"Coca-Cola de Vidrio 500ml","q":1}]},
      {"c":2,"s":"in_transit","ago":47,"driver":"ind","items":[
         {"p":"Costra de Asada","q":2},{"p":"Flan Napolitano","q":2}]},

      {"c":3,"s":"delivered","ago":150,"driver":"ind","items":[
         {"p":"Taco al Pastor","q":8},{"p":"Agua de Jamaica Grande (1L)","q":1}]},
      {"c":4,"s":"delivered","ago":420,"driver":"own","items":[
         {"p":"Gringa Clásica","q":3},{"p":"Orden de Guacamole","q":1}]},
      {"c":5,"s":"delivered","ago":1560,"driver":"ind","items":[
         {"p":"Taco Campechano","q":5,"m":[{"name":"Queso Oaxaca Fundido","price":15}]}]},
      {"c":1,"s":"delivered","ago":1700,"driver":"own","items":[
         {"p":"Costra de Pastor","q":2},{"p":"Frijoles Charros","q":2}]},
      {"c":2,"s":"delivered","ago":2950,"driver":"ind","items":[
         {"p":"Taco de Bistec (Asada)","q":4},{"p":"Taco al Pastor","q":4},
         {"p":"Agua de Horchata Grande (1L)","q":1}]},
      {"c":3,"s":"delivered","ago":4400,"driver":"own","items":[
         {"p":"Volcán de Suadero","q":3},{"p":"Arroz con Leche","q":2}]},
      {"c":4,"s":"delivered","ago":5800,"driver":"ind","items":[
         {"p":"Taco de Suadero","q":6}]},
      {"c":5,"s":"delivered","ago":7300,"driver":"own","items":[
         {"p":"Gringa Clásica","q":1},{"p":"Coca-Cola de Vidrio 500ml","q":1}]},

      {"c":1,"s":"cancelled","ago":180,"by":"client","reason":"Me equivoqué de dirección.","items":[
         {"p":"Taco al Pastor","q":3}]},
      {"c":4,"s":"cancelled","ago":3300,"by":"business","reason":"Producto agotado","items":[
         {"p":"Costra de Asada","q":4}]},

      {"c":5,"s":"cancelled","ago":260,"by":"system","reason":"El negocio no respondió a tiempo","items":[
         {"p":"Taco al Pastor","q":5},{"p":"Coca-Cola de Vidrio 500ml","q":2}]},
      {"c":2,"s":"cancelled","ago":1250,"by":"system","reason":"El negocio no respondió a tiempo","items":[
         {"p":"Gringa Clásica","q":2}]}
    ]'::jsonb;

    FOR i IN 0..jsonb_array_length(v_orders) - 1 LOOP
        v_o := v_orders -> i;
        v_client_idx := (v_o->>'c')::int;
        v_status := v_o->>'s';
        v_created := now() - ((v_o->>'ago')::int || ' minutes')::interval;
        v_driver := CASE v_o->>'driver' WHEN 'own' THEN v_own_driver WHEN 'ind' THEN v_ind_driver END;
        v_driver_type := CASE v_o->>'driver' WHEN 'own' THEN 'business' WHEN 'ind' THEN 'independent' END;

        -- Subtotal = suma de (precio + extras) * cantidad
        v_subtotal := 0;
        FOR v_it IN SELECT * FROM jsonb_array_elements(v_o->'items') LOOP
            SELECT id, price INTO v_product FROM public.products
            WHERE business_id = v_business_id AND name = v_it->>'p' LIMIT 1;
            IF v_product.id IS NULL THEN
                RAISE EXCEPTION 'Producto "%" no existe en el negocio. Carga dummy_data_taqueria.sql', v_it->>'p';
            END IF;
            SELECT COALESCE(SUM((m->>'price')::numeric), 0) INTO v_mods_total
            FROM jsonb_array_elements(COALESCE(v_it->'m', '[]'::jsonb)) AS m;
            v_subtotal := v_subtotal + (v_product.price + v_mods_total) * (v_it->>'q')::int;
        END LOOP;

        INSERT INTO public.orders (
            business_id, client_id, driver_id, driver_type, delivery_address_text, delivery_location,
            subtotal, delivery_cost, platform_fee, total, status, payment_status, notes,
            cancelled_by, cancellation_reason, created_at, updated_at, delivered_at, expires_at
        ) VALUES (
            v_business_id, v_clients[v_client_idx],
            CASE WHEN v_status IN ('assigned','in_transit','delivered') THEN v_driver END,
            CASE WHEN v_status IN ('assigned','in_transit','delivered') THEN v_driver_type END,
            v_client_addresses[v_client_idx],
            jsonb_build_object(
                'lat', round(((v_location->>'lat')::numeric + ((random() - 0.5) * 0.02)::numeric), 6),
                'lng', round(((v_location->>'lng')::numeric + ((random() - 0.5) * 0.02)::numeric), 6)),
            v_subtotal, v_delivery_cost, 4, v_subtotal + v_delivery_cost, v_status,
            CASE WHEN v_status = 'delivered' THEN 'paid' ELSE 'pending' END,
            v_o->>'notes',
            CASE WHEN v_status = 'cancelled' THEN v_o->>'by' END,
            CASE WHEN v_status = 'cancelled' THEN v_o->>'reason' END,
            v_created,
            v_created + interval '2 minutes',
            CASE WHEN v_status = 'delivered' THEN v_created + interval '40 minutes' END,
            -- pending: vence dentro de "exp" minutos (más amplio que el real, para poder probar);
            -- vencidos por sistema: created_at + 10 min.
            CASE WHEN v_status = 'pending' THEN now() + ((v_o->>'exp')::int || ' minutes')::interval
                 WHEN v_o->>'by' = 'system' THEN v_created + interval '10 minutes' END
        ) RETURNING id INTO v_order_id;

        FOR v_it IN SELECT * FROM jsonb_array_elements(v_o->'items') LOOP
            SELECT id, price INTO v_product FROM public.products
            WHERE business_id = v_business_id AND name = v_it->>'p' LIMIT 1;
            INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, selected_modifiers)
            VALUES (v_order_id, v_product.id, (v_it->>'q')::int, v_product.price,
                    COALESCE(v_it->'m', '[]'::jsonb));
        END LOOP;
    END LOOP;

    RAISE NOTICE 'Listo: % pedidos de prueba para el negocio %', jsonb_array_length(v_orders), v_business_id;
END $$;
