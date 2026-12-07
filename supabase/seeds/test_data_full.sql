-- ==========================================================================================
-- DATOS DE PRUEBA COMPLETOS DE COCO  (BORRA TODO Y VUELVE A CREAR)
--
--  * Borra TODOS los datos de la app: usuarios (auth.users + public.users), negocios, catálogo,
--    pedidos, repartidores, direcciones, notificaciones… Conserva los catálogos de configuración
--    (business_categories, vehicle_types) y la tabla platform_settings (solo ajusta sus valores).
--  * No toca Storage (las imágenes subidas por usuarios quedan huérfanas; bórralas desde el panel).
--  * Crea usuarios para cada flujo (admin, clientes, repartidores, dueños de negocio) con la MISMA
--    contraseña, 18 negocios de todas las categorías con catálogo, pedidos en todos los estados,
--    citas, mandados, reseñas, liquidaciones y configuración de administrador.
--  * Las credenciales y los flujos de prueba están en TEST_ACCOUNTS.local.md (ignorado por git).
--
-- Ejecutar completo en Supabase > SQL Editor (rol postgres). Es una sola transacción: si algo
-- falla no cambia nada. Se puede volver a ejecutar las veces que haga falta.
-- ==========================================================================================

BEGIN;

SELECT set_config('coco.business_admin', 'on', true);

-- ------------------------------------------------------------------------------------------
-- 0. LIMPIEZA
-- ------------------------------------------------------------------------------------------
TRUNCATE
  public.order_push_reminders, public.order_reviews, public.order_pins, public.order_incidents,
  public.order_counteroffers, public.order_offers, public.order_items, public.service_reports,
  public.orders,
  public.product_cross_sell_items, public.product_cross_sell_groups,
  public.product_modifiers, public.product_sections, public.products, public.sections,
  public.modifier_options, public.modifier_groups,
  public.business_hours, public.business_favorites, public.business_payment_info,
  public.business_drivers, public.businesses,
  public.driver_availability, public.driver_link_codes, public.driver_presence,
  public.driver_settlements, public.driver_vehicles,
  public.user_addresses, public.user_notifications, public.push_tokens, public.code_redeem_attempts,
  public.users
CASCADE;
DELETE FROM auth.users;

-- ------------------------------------------------------------------------------------------
-- Ayudantes temporales (desaparecen al terminar la sesión)
-- ------------------------------------------------------------------------------------------
CREATE TEMP SEQUENCE imgseq;

-- Foto real por palabra clave (loremflickr: misma foto por "lock").
CREATE FUNCTION pg_temp.img(kw text, w int, h int) RETURNS text LANGUAGE sql AS
$$ SELECT 'https://loremflickr.com/' || w || '/' || h || '/' || kw || '?lock=' || nextval('pg_temp.imgseq') $$;

CREATE FUNCTION pg_temp.uid(prefix text, n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT (prefix || '0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- Horario semanal: abre, cierra y días cerrados (0 = domingo).
CREATE FUNCTION pg_temp.hrs(o text, c text, closed int[]) RETURNS jsonb LANGUAGE sql AS
$$ SELECT jsonb_agg(jsonb_build_object('day', d, 'open', o, 'close', c, 'isClosed', d = ANY (closed)) ORDER BY d)
   FROM generate_series(0, 6) d $$;

-- Usuario con contraseña, listo para iniciar sesión.
CREATE FUNCTION pg_temp.mk_user(p_id uuid, p_email text, p_name text, p_phone text, p_role text, p_status text DEFAULT 'active')
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    crypt('Coco1234!', gen_salt('bf')), now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('role', p_role, 'name', p_name, 'email_verified', true), now(), now());
  INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), p_id::text, p_id,
    jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true, 'phone_verified', false),
    'email', now(), now(), now());
  -- Si el trigger handle_new_user ya creó la fila, se completa; si no, se crea.
  INSERT INTO public.users (id, email, name, phone, role, status)
  VALUES (p_id, p_email, p_name, p_phone, p_role, p_status)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status;
END $$;

-- ------------------------------------------------------------------------------------------
-- 1. USUARIOS
--    a = admin · c = clientes · d = repartidores · b = dueños de negocio
-- ------------------------------------------------------------------------------------------
SELECT pg_temp.mk_user(pg_temp.uid('a', 1), 'admin@coco.test', 'Administración Coco', '3191000000', 'admin');

SELECT pg_temp.mk_user(pg_temp.uid('c', n), e, nm, ph, 'client', st) FROM (VALUES
  (1, 'cliente.nuevo@coco.test',          'Luis Ramírez Soto',     '3192000001', 'active'),
  (2, 'cliente.frecuente@coco.test',      'Ana Torres Beltrán',    '3192000002', 'active'),
  (3, 'cliente.activo@coco.test',         'Sofía Hernández Lara',  '3192000003', 'active'),
  (4, 'cliente.citas@coco.test',          'Carlos Mendoza Ruiz',   '3192000004', 'active'),
  (5, 'cliente.cancelaciones@coco.test',  'Daniela Ríos Castillo', '3192000005', 'active'),
  (6, 'cliente.suspendido@coco.test',     'Jorge Pineda Salas',    '3192000006', 'suspended')
) AS t(n, e, nm, ph, st);

SELECT pg_temp.mk_user(pg_temp.uid('d', n), e, nm, ph, 'driver', st) FROM (VALUES
  (1, 'repartidor.independiente@coco.test', 'Javier Soto Cabrera',      '3193000001', 'active'),
  (2, 'repartidor.propio@coco.test',        'Miguel Ángel Prado Díaz',  '3193000002', 'active'),
  (3, 'repartidor.nuevo@coco.test',         'Luis Fernando Vega Mora',  '3193000003', 'active'),
  (4, 'repartidor.invitado@coco.test',      'Rosa Elena Cruz Franco',   '3193000004', 'active'),
  (5, 'repartidor.flete@coco.test',         'Héctor Salazar Ibarra',    '3193000005', 'active'),
  (6, 'repartidor.pausado@coco.test',       'Iván Cortés Nava',         '3193000006', 'active'),
  (7, 'repartidor.suspendido@coco.test',    'Raúl Beltrán Ochoa',       '3193000007', 'suspended')
) AS t(n, e, nm, ph, st);

SELECT pg_temp.mk_user(pg_temp.uid('b', n), 'negocio.' || slug || '@coco.test', nm, ph, 'business') FROM (VALUES
  (1,  'multi',        'Roberto Cárdenas Villa',     '3194000001'),
  (2,  'panaderia',    'Guadalupe Ibarra Montes',    '3194000002'),
  (3,  'abarrotes',    'María de Jesús Ortega',      '3194000003'),
  (4,  'farmacia',     'Alejandro Núñez Pérez',      '3194000004'),
  (5,  'tienda',       'Lupita Orozco Meza',         '3194000005'),
  (6,  'ferreteria',   'Ramón Esquivel Torres',      '3194000006'),
  (7,  'mascotas',     'Fernanda Lizárraga Soto',    '3194000007'),
  (8,  'floreria',     'Aurora Bugarín Cano',        '3194000008'),
  (9,  'belleza',      'Estefanía Robles Ponce',     '3194000009'),
  (10, 'dental',       'Paola Sandoval Guerrero',    '3194000010'),
  (11, 'reparaciones', 'Ernesto Ramos Beltrán',      '3194000011'),
  (12, 'auto',         'Armando Quintero Lugo',      '3194000012'),
  (13, 'contable',     'Marisol Hernández Ayala',    '3194000013'),
  (14, 'academia',     'Teresa Gómez Ledesma',       '3194000014'),
  (15, 'foto',         'Daniel Arreola Pineda',      '3194000015'),
  (16, 'rinconcito',   'Silvia Camacho Reyes',       '3194000016'),
  (17, 'pizzeria',     'Marco Antonio Bernal',       '3194000017')
) AS t(n, slug, nm, ph);

-- ------------------------------------------------------------------------------------------
-- 2. DIRECCIONES Y FAVORITOS DE CLIENTES  (Tuxpan, Nayarit)
-- ------------------------------------------------------------------------------------------
INSERT INTO public.user_addresses (user_id, name, address, location, is_default) VALUES
  (pg_temp.uid('c', 2), 'Casa',          'Calle Hidalgo 124, Col. Centro, Tuxpan, Nayarit',        '{"lat":21.9561,"lng":-105.2480}', true),
  (pg_temp.uid('c', 2), 'Trabajo',       'Av. Juárez 56 int. 2, Col. Los Pinos, Tuxpan, Nayarit',  '{"lat":21.9588,"lng":-105.2452}', false),
  (pg_temp.uid('c', 2), 'Casa de mamá',  'Calle Morelos 310, Col. Las Palmas, Tuxpan, Nayarit',    '{"lat":21.9530,"lng":-105.2511}', false),
  (pg_temp.uid('c', 3), 'Casa',          'Privada Los Cedros 8, Col. Jardines, Tuxpan, Nayarit',   '{"lat":21.9602,"lng":-105.2503}', true),
  (pg_temp.uid('c', 3), 'Oficina',       'Calle Allende 45, Col. Centro, Tuxpan, Nayarit',         '{"lat":21.9557,"lng":-105.2469}', false),
  (pg_temp.uid('c', 4), 'Casa',          'Blvd. del Mar 702, Col. Costa Azul, Tuxpan, Nayarit',    '{"lat":21.9498,"lng":-105.2547}', true),
  (pg_temp.uid('c', 5), 'Casa',          'Calle Zaragoza 98, Col. Reforma, Tuxpan, Nayarit',       '{"lat":21.9575,"lng":-105.2431}', true),
  (pg_temp.uid('c', 6), 'Casa',          'Calle Obregón 33, Col. Centro, Tuxpan, Nayarit',         '{"lat":21.9549,"lng":-105.2492}', true);

-- ------------------------------------------------------------------------------------------
-- 3. NEGOCIOS (18, todas las categorías) CON CATÁLOGO
--    Producto: [nombre, descripción, precio, foto, etiquetas, grupo de extras, {opciones}]
--    opciones: cmp (precio anterior), cal, max, kind=service, dur (min), pt=estimated, off, so
-- ------------------------------------------------------------------------------------------
CREATE TEMP TABLE tb (k text PRIMARY KEY, id uuid, owner int);
CREATE TEMP TABLE tp (bk text, name text, id uuid, price numeric, kind text, price_type text, dur int);
CREATE TEMP TABLE tg (bk text, name text, id uuid);

DO $biz$
DECLARE
  data jsonb := $j$[
  {"k":"taqueria","o":1,"n":"Taquería El Trompo Loco","c":"food",
   "d":"Los mejores tacos al pastor de Tuxpan, con tortilla hecha a mano y salsas de la casa. Abrimos de noche, cuando más se antoja.",
   "a":"Calle Hidalgo 124, Col. Centro, Tuxpan, Nayarit","ph":"3191110001","st":"active","open":true,"auto":false,
   "dc":25,"mo":80,"prep":20,"m":["delivery","pickup"],"h":["18:00","01:00",[2]],"cv":"tacos","lg":"taco","plan":"premium","debt":312,"rt":4.7,"to":1240,"lat":0,"lng":0,
   "mg":[["Salsa","Salsa obligatoria",1,1,[["Roja",0],["Verde",0],["Habanero",0],["Sin salsa",0]]],
         ["Extras para tacos","Extras tacos",0,3,[["Queso Oaxaca fundido",15],["Aguacate en rebanadas",12],["Doble porción de carne",20]]]],
   "sec":[["Tacos","grid",null,[
       ["Taco al pastor","Tortilla de maíz, carne al pastor, piña, cilantro y cebolla",25,"tacos","popular,spicy","Extras para tacos",{"cal":180}],
       ["Taco de bistec","Bistec de res a la plancha con cebolla y cilantro",28,"","","Extras para tacos",{}],
       ["Taco de suadero","Suadero dorado en su grasa, cebolla y cilantro",26,"","","Extras para tacos",{}],
       ["Taco campechano","Mitad bistec, mitad chorizo",30,"","spicy","Extras para tacos",{}]]],
     ["Especialidades","list",null,[
       ["Gringa clásica","Dos tortillas de harina con pastor y queso fundido",65,"quesadilla","popular,contains_dairy","Salsa",{}],
       ["Costra de pastor","Tortilla de queso dorado con pastor, piña y cilantro",70,"tacos","contains_dairy","Salsa",{"cmp":79}],
       ["Volcán de suadero","Tostada con queso gratinado y suadero",48,"","contains_dairy","Salsa",{}]]],
     ["Guarniciones","list",null,[
       ["Orden de guacamole","Aguacate machacado con cebolla, cilantro y limón",45,"guacamole","vegan","",{}],
       ["Frijoles charros","Frijoles con tocino, chorizo y chile",35,"","","",{"so":true}]]],
     ["Bebidas","grid",null,[
       ["Agua de horchata 1 L","Horchata natural con canela",45,"horchata","vegan","",{}],
       ["Agua de jamaica 1 L","Jamaica natural, poco azúcar",45,"","vegan","",{}],
       ["Coca-Cola de vidrio 500 ml","Bien fría",28,"","","",{"max":6}]]],
     ["Postres","list",null,[
       ["Flan napolitano","Flan casero con caramelo",38,"flan","contains_dairy","",{}],
       ["Arroz con leche","Con canela y pasitas",32,"","contains_dairy","",{"off":true}]]]],
   "xs":[["Taco al pastor","¿Algo para tomar?","grid",[["Agua de horchata 1 L",null],["Coca-Cola de vidrio 500 ml",25]]],
         ["Gringa clásica","Complementa tu gringa","list",[["Orden de guacamole",null]]]]},

  {"k":"cafe","o":1,"n":"Café Brote","c":"cafe",
   "d":"Café de especialidad de Nayarit, desayunos y postres hechos cada mañana. Un lugar tranquilo para trabajar o platicar.",
   "a":"Av. Juárez 210, Col. Centro, Tuxpan, Nayarit","ph":"3191110002","st":"active","open":true,"auto":true,
   "dc":20,"mo":0,"prep":12,"m":["delivery","pickup"],"h":["07:00","21:00",[]],"cv":"coffee","lg":"coffee","plan":"basic","debt":96,"rt":4.9,"to":860,"lat":1,"lng":1,
   "mg":[["Tamaño","Tamaño bebida",1,1,[["Chico",0],["Mediano",8],["Grande",15]]],
         ["Tipo de leche","Leche",0,1,[["Entera",0],["Deslactosada",0],["Avena",10],["Almendra",12]]],
         ["Shot extra","Extra espresso",0,2,[["Espresso extra",12]]]],
   "sec":[["Desayunos","list",{"days":[0,1,2,3,4,5,6],"start":"07:00","end":"12:00"},[
       ["Chilaquiles verdes","Con pollo deshebrado, crema, queso y frijoles",85,"chilaquiles","popular,contains_dairy","",{}],
       ["Molletes","Bolillo con frijoles, queso gratinado y pico de gallo",58,"","vegetarian,contains_dairy","",{}],
       ["Hot cakes con miel","Tres hot cakes con mantequilla y miel de maple",68,"pancakes","vegetarian,contains_dairy","",{}]]],
     ["Café caliente","grid",null,[
       ["Americano","Espresso largo",38,"","vegan","Tamaño",{}],
       ["Latte","Espresso con leche vaporizada",52,"latte","popular,contains_dairy","Tamaño,Tipo de leche,Shot extra",{}],
       ["Capuchino","Espresso, leche y espuma",52,"","contains_dairy","Tamaño,Tipo de leche",{}],
       ["Mocha","Espresso, chocolate y leche",58,"","contains_dairy","Tamaño,Tipo de leche",{}]]],
     ["Café frío","grid",null,[
       ["Cold brew","Café infusionado 18 horas",55,"coldbrew","vegan","Tamaño",{}],
       ["Frappé de caramelo","Café, hielo, caramelo y crema batida",68,"frappe","contains_dairy","Tamaño",{}]]],
     ["Postres","list",null,[
       ["Pastel de zanahoria (rebanada)","Con betún de queso crema y nuez",62,"carrotcake","contains_dairy,contains_nuts","",{}],
       ["Cheesecake de fresa","Base de galleta y mermelada casera",65,"cheesecake","vegetarian,contains_dairy","",{"so":true}],
       ["Galleta de avena","Con pasas y canela",28,"","vegetarian","",{}]]]],
   "xs":[["Latte","Acompáñalo con algo dulce","list",[["Pastel de zanahoria (rebanada)",null],["Galleta de avena",null]]]]},

  {"k":"panaderia","o":2,"n":"Panadería La Espiga","c":"bakery",
   "d":"Pan recién horneado todos los días desde las 6 de la mañana. Pasteles por encargo y pan de temporada.",
   "a":"Calle Morelos 215, Col. Las Palmas, Tuxpan, Nayarit","ph":"3191110003","st":"active","open":true,"auto":true,
   "dc":20,"mo":0,"prep":15,"m":["delivery","pickup"],"h":["06:00","21:00",[]],"cv":"bakery","lg":"bread","plan":"basic","debt":58,"rt":4.8,"to":2100,"lat":2,"lng":0,
   "mg":[["Sabor del pastel","Sabor pastel",1,1,[["Vainilla",0],["Chocolate",0],["Fresa",0]]]],
   "sec":[["Pan dulce","grid",null,[
       ["Concha","Concha de vainilla o chocolate",14,"concha","vegetarian","",{}],
       ["Oreja","Hojaldre caramelizado",16,"","vegetarian","",{}],
       ["Cuernito","Mantequilla y hojaldre",15,"croissant","vegetarian,contains_dairy","",{}],
       ["Empanada de piña","Rellena de piña natural",18,"","vegetarian","",{}],
       ["Polvorón","Polvorón de naranja",12,"","vegetarian,contains_nuts","",{}]]],
     ["Pan de sal","list",null,[
       ["Bolillo","Crujiente, recién hecho",5,"","vegan","",{}],
       ["Telera","Ideal para tortas",7,"","vegan","",{}],
       ["Baguette","Barra de 40 cm",28,"baguette","vegan","",{}]]],
     ["Pasteles","list",null,[
       ["Pastel tres leches (8 porciones)","El clásico, húmedo y suave",380,"cake","contains_dairy","Sabor del pastel",{"cmp":420}],
       ["Pastel de chocolate (rebanada)","Bizcocho de chocolate con ganache",55,"chocolatecake","contains_dairy","",{}],
       ["Pastel personalizado","Pídelo con 48 horas de anticipación",450,"birthdaycake","contains_dairy","Sabor del pastel",{}]]],
     ["De temporada","list",null,[
       ["Rosca de reyes","Con fruta cristalizada y muñeco",220,"","vegetarian","",{"max":3}]]]],
   "xs":[["Concha","Para acompañar","list",[["Oreja",null],["Cuernito",null]]]]},

  {"k":"abarrotes","o":3,"n":"Abarrotes Doña Chuy","c":"grocery",
   "d":"Tu tiendita de confianza. Despensa, botanas, bebidas y artículos de limpieza con envío a domicilio.",
   "a":"Calle Zaragoza 76, Col. Reforma, Tuxpan, Nayarit","ph":"3191110004","st":"active","open":true,"auto":false,
   "dc":15,"mo":100,"prep":15,"m":["delivery","pickup"],"h":["07:00","22:00",[]],"cv":"grocery","lg":"","plan":"free","debt":0,"rt":4.6,"to":3400,"lat":3,"lng":1,
   "mg":[],
   "sec":[["Despensa","list",null,[
       ["Leche entera 1 L","Leche pasteurizada",28,"milk","contains_dairy","",{}],
       ["Huevo blanco 12 piezas","Huevo fresco de granja",42,"eggs","","",{"max":4}],
       ["Frijol negro 1 kg","Frijol de la región",38,"","vegan","",{}],
       ["Arroz 1 kg","Grano largo",32,"","vegan","",{}],
       ["Aceite vegetal 1 L","Aceite de canola",45,"","vegan","",{"cmp":52}],
       ["Azúcar 1 kg","Azúcar estándar",30,"","vegan","",{}]]],
     ["Botanas","grid",null,[
       ["Papas fritas 45 g","Sal y limón",18,"chips","vegan","",{}],
       ["Cacahuates japoneses","Bolsa de 100 g",22,"","contains_nuts","",{}],
       ["Galletas Marías","Paquete de 170 g",16,"","vegetarian","",{}]]],
     ["Bebidas","grid",null,[
       ["Refresco de cola 2 L","Bien frío",35,"soda","","",{"max":6}],
       ["Agua purificada 1.5 L","",15,"","vegan","",{}],
       ["Jugo de naranja 1 L","100% natural",32,"orangejuice","vegan","",{}]]],
     ["Limpieza","list",null,[
       ["Cloro 1 L","",22,"","","",{}],
       ["Detergente en polvo 1 kg","",48,"","","",{}],
       ["Papel higiénico 4 rollos","",36,"","","",{}]]]],
   "xs":[]},

  {"k":"farmacia","o":4,"n":"Farmacia San Rafael","c":"pharmacy",
   "d":"Medicamentos de libre venta, cuidado personal y artículos para bebé. Atención de lunes a domingo.",
   "a":"Av. Juárez 330, Col. Centro, Tuxpan, Nayarit","ph":"3191110005","st":"active","open":true,"auto":true,
   "dc":20,"mo":0,"prep":10,"m":["delivery","pickup"],"h":["08:00","22:00",[]],"cv":"pharmacy","lg":"pharmacy","plan":"basic","debt":140,"rt":4.8,"to":1560,"lat":4,"lng":2,
   "mg":[],
   "sec":[["Medicamentos de libre venta","list",null,[
       ["Paracetamol 500 mg (20 tabletas)","Para dolor y fiebre",38,"pills","","",{"max":3}],
       ["Ibuprofeno 400 mg (10 tabletas)","Antiinflamatorio",45,"","","",{"max":3}],
       ["Loratadina 10 mg (10 tabletas)","Antihistamínico",52,"","","",{}],
       ["Omeprazol 20 mg (14 cápsulas)","Para acidez y reflujo",68,"","","",{}],
       ["Suero oral sabor manzana","Rehidratante, 500 ml",32,"","","",{}]]],
     ["Cuidado personal","grid",null,[
       ["Alcohol etílico 250 ml","",28,"","","",{}],
       ["Gel antibacterial 250 ml","",35,"","","",{}],
       ["Cubrebocas (50 piezas)","",79,"facemask","","",{}],
       ["Termómetro digital","Lectura en 10 segundos",120,"thermometer","","",{}]]],
     ["Bebé","list",null,[
       ["Pañales etapa 3 (20 piezas)","",185,"diapers","","",{}],
       ["Fórmula infantil 400 g","Etapa 1",310,"","","",{}]]],
     ["Vitaminas","list",null,[
       ["Vitamina C 500 mg (24 tabletas)","",95,"vitamins","","",{"cmp":110}]]]],
   "xs":[]},

  {"k":"tienda","o":5,"n":"Regalos y Más Lupita","c":"retail",
   "d":"Regalos, papelería, accesorios de celular y ropa básica. Personalizamos tazas y playeras.",
   "a":"Calle Allende 120, Col. Centro, Tuxpan, Nayarit","ph":"3191110006","st":"active","open":true,"auto":false,
   "dc":25,"mo":0,"prep":25,"m":["delivery","pickup"],"h":["09:30","20:30",[0]],"cv":"giftshop","lg":"gift","plan":"free","debt":0,"rt":4.5,"to":410,"lat":0,"lng":2,
   "mg":[["Talla","Talla de playera",1,1,[["CH",0],["M",0],["G",0],["XG",10]]]],
   "sec":[["Regalos","grid",null,[
       ["Taza personalizada","Con tu foto o mensaje, lista en 24 horas",120,"mug","","",{}],
       ["Peluche oso 65 cm","Suave y abrazable",280,"teddybear","","",{}],
       ["Globo metálico de cumpleaños","Inflado con helio",45,"balloon","","",{}],
       ["Tarjeta de felicitación","",30,"","","",{}]]],
     ["Papelería","list",null,[
       ["Cuaderno profesional 100 hojas","",48,"notebook","","",{}],
       ["Kit de útiles escolares","Lápices, colores, goma y sacapuntas",95,"","","",{}]]],
     ["Electrónica","grid",null,[
       ["Audífonos Bluetooth","Hasta 20 horas de batería",249,"headphones","","",{"cmp":299}],
       ["Cargador USB-C 20 W","Carga rápida",129,"charger","","",{}],
       ["Cable USB-C 1 m","",79,"","","",{}]]],
     ["Ropa","grid",null,[
       ["Playera básica de algodón","100% algodón, varios colores",149,"tshirt","","Talla",{}],
       ["Gorra ajustable","",129,"cap","","",{}]]]],
   "xs":[["Peluche oso 65 cm","Hazlo especial","grid",[["Globo metálico de cumpleaños",null],["Tarjeta de felicitación",null]]]]},

  {"k":"ferreteria","o":6,"n":"Ferretería El Tornillo","c":"hardware",
   "d":"Herramientas, materiales de construcción, electricidad y plomería. Entregas de material pesado en camioneta.",
   "a":"Carretera a Santiago Ixcuintla km 1, Tuxpan, Nayarit","ph":"3191110007","st":"suspended","open":false,"auto":false,
   "dc":60,"mo":300,"prep":30,"m":["delivery","pickup"],"h":["08:00","18:00",[0]],"cv":"","lg":"tools","plan":"basic","debt":1800,"rt":4.2,"to":670,"lat":1,"lng":3,"min_vehicle":"pickup",
   "mg":[["Color de pintura","Color",1,1,[["Blanco",0],["Beige",0],["Gris perla",0],["Azul cielo",40]]]],
   "sec":[["Herramientas","grid",null,[
       ["Martillo de acero 16 oz","Mango de fibra de vidrio",120,"hammer","","",{}],
       ["Juego de desarmadores (6 piezas)","",145,"screwdriver","","",{}],
       ["Pinzas de presión","",98,"","","",{}],
       ["Cinta métrica 5 m","",65,"","","",{}]]],
     ["Materiales","list",null,[
       ["Cemento gris 50 kg","Saco de cemento Portland",235,"cement","","",{"max":20}],
       ["Varilla de 3/8 pulgadas (12 m)","",189,"","","",{}],
       ["Pintura vinílica 19 L","Cubeta rendimiento 250 m²",1450,"paint","","Color de pintura",{}]]],
     ["Electricidad y plomería","list",null,[
       ["Cable calibre 12 (rollo 100 m)","",890,"","","",{}],
       ["Foco LED 9 W","Luz blanca",32,"","","",{}],
       ["Apagador sencillo","",38,"","","",{}],
       ["Tubo PVC 1/2 pulgada (6 m)","",62,"","","",{}],
       ["Llave mezcladora para lavabo","",380,"","","",{}]]]],
   "xs":[]},

  {"k":"mascotas","o":7,"n":"Mundo Mascota","c":"pets",
   "d":"Alimento, accesorios y cuidado para perros y gatos. Te asesoramos para elegir lo mejor para tu mascota.",
   "a":"Calle Obregón 140, Col. Centro, Tuxpan, Nayarit","ph":"3191110008","st":"active","open":true,"auto":true,
   "dc":25,"mo":150,"prep":15,"m":["delivery","pickup"],"h":["09:00","20:00",[]],"cv":"puppy","lg":"dog","plan":"basic","debt":72,"rt":4.9,"to":530,"lat":2,"lng":3,
   "mg":[],
   "sec":[["Perros","list",null,[
       ["Croquetas adulto 4 kg","Pollo y arroz",245,"dogfood","","",{}],
       ["Croquetas cachorro 2 kg","Con DHA",160,"","","",{}],
       ["Lata de alimento húmedo 380 g","Res y verduras",42,"","","",{}]]],
     ["Gatos","list",null,[
       ["Croquetas para gato 1.5 kg","Pescado",135,"catfood","","",{}],
       ["Arena sanitaria 4 kg","Aglomerante sin aroma",98,"catlitter","","",{}]]],
     ["Accesorios","grid",null,[
       ["Collar ajustable","Varias tallas",85,"dogcollar","","",{}],
       ["Correa de 1.5 m","",110,"","","",{}],
       ["Plato de acero inoxidable","",55,"","","",{}],
       ["Juguete de cuerda","",45,"dogtoy","","",{}],
       ["Shampoo para mascotas 250 ml","",90,"","","",{}]]]],
   "xs":[["Croquetas adulto 4 kg","No olvides el plato","grid",[["Plato de acero inoxidable",null],["Juguete de cuerda",null]]]]},

  {"k":"floreria","o":8,"n":"Florería Bugambilia","c":"florist",
   "d":"Ramos, arreglos y plantas para cada ocasión. Entrega el mismo día en Tuxpan.",
   "a":"Calle Hidalgo 58, Col. Centro, Tuxpan, Nayarit","ph":"3191110009","st":"pending_approval","open":false,"auto":false,
   "dc":30,"mo":0,"prep":45,"m":["delivery"],"h":["09:00","19:00",[0]],"cv":"flowers","lg":"flower","plan":"free","debt":0,"rt":0,"to":0,"lat":3,"lng":2,
   "mg":[["Complementos","Complementos ramo",0,3,[["Tarjeta dedicatoria",20],["Caja de chocolates",85],["Globo con mensaje",45]]]],
   "sec":[["Ramos","grid",null,[
       ["Ramo de 12 rosas rojas","Envuelto en papel kraft con liston",450,"roses","popular","Complementos",{}],
       ["Ramo de girasoles","Seis girasoles con follaje",380,"sunflowers","","Complementos",{}],
       ["Ramo mixto de temporada","Flores variadas del día",320,"bouquet","","Complementos",{}]]],
     ["Arreglos","list",null,[
       ["Arreglo de cumpleaños","Flores en base de cerámica",520,"flowerarrangement","","Complementos",{}],
       ["Caja de rosas","Doce rosas en caja redonda",690,"rosebox","","Complementos",{}]]],
     ["Plantas","grid",null,[
       ["Suculenta en maceta","Maceta de barro de 10 cm",75,"succulent","","",{}],
       ["Orquídea phalaenopsis","Planta de interior",420,"orchid","","",{}]]]],
   "xs":[]},

  {"k":"belleza","o":9,"n":"Barbería y Salón Estilo","c":"beauty",
   "d":"Cortes, color, uñas y tratamientos. Cuatro estilistas para atenderte con cita, sin esperas.",
   "a":"Calle Allende 88, Col. Centro, Tuxpan, Nayarit","ph":"3191110010","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":20,"m":["service"],"places":["at_business"],"slot":30,"cap":3,"dep":50,"hold":120,"refund":2,"h":["10:00","19:00",[0,1]],"cv":"barbershop","lg":"scissors","plan":"premium","debt":88,"rt":4.9,"to":1180,"lat":4,"lng":3,
   "mg":[],
   "sec":[["Cortes","list",null,[
       ["Corte de caballero","Corte clásico o degradado, incluye lavado",120,"haircut","","",{"kind":"service","dur":30}],
       ["Corte y arreglo de barba","Corte, perfilado de barba y toalla caliente",180,"barber","popular","",{"kind":"service","dur":50}],
       ["Corte de niño","Hasta 12 años",90,"","","",{"kind":"service","dur":30}]]],
     ["Color y tratamientos","list",null,[
       ["Tinte completo","El precio final depende del largo y tipo de cabello",450,"haircolor","","",{"kind":"service","dur":120,"pt":"estimated"}],
       ["Mechas balayage","Precio estimado, se confirma en la cita",900,"","","",{"kind":"service","dur":150,"pt":"estimated"}],
       ["Tratamiento de keratina","",650,"","","",{"kind":"service","dur":90}]]],
     ["Uñas","grid",null,[
       ["Manicure en gel","Incluye diseño sencillo",220,"manicure","","",{"kind":"service","dur":60}],
       ["Pedicure spa","Exfoliación, masaje e hidratación",280,"pedicure","","",{"kind":"service","dur":75}],
       ["Uñas acrílicas","Precio según diseño",350,"","","",{"kind":"service","dur":90,"pt":"estimated"}]]]],
   "xs":[]},

  {"k":"dental","o":10,"n":"Consultorio Dental Sonrisa","c":"health",
   "d":"Odontología general y estética dental. Primera valoración sin compromiso. Material esterilizado y atención con cita.",
   "a":"Av. Juárez 405, Col. Centro, Tuxpan, Nayarit","ph":"3191110011","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":15,"m":["service"],"places":["at_business"],"slot":30,"cap":1,"dep":100,"hold":180,"refund":3,"h":["09:00","19:00",[0]],"cv":"dentist","lg":"tooth","plan":"premium","debt":0,"rt":5,"to":640,"lat":0,"lng":4,
   "mg":[],
   "sec":[["Consultas","list",null,[
       ["Consulta de valoración","Revisión general y plan de tratamiento",250,"","","",{"kind":"service","dur":30}],
       ["Radiografía dental","",150,"xray","","",{"kind":"service","dur":15}]]],
     ["Tratamientos","list",null,[
       ["Limpieza dental","Profilaxis con ultrasonido",450,"dentalcleaning","popular","",{"kind":"service","dur":45}],
       ["Resina (por pieza)","El precio depende del tamaño de la caries",600,"","","",{"kind":"service","dur":60,"pt":"estimated"}],
       ["Extracción simple","",700,"","","",{"kind":"service","dur":45,"pt":"estimated"}],
       ["Blanqueamiento dental","Tratamiento en consultorio",1800,"teethwhitening","","",{"kind":"service","dur":90}]]]],
   "xs":[]},

  {"k":"reparaciones","o":11,"n":"Servicio Técnico Ramos","c":"repairs",
   "d":"Reparación de electrodomésticos, plomería y electricidad en tu casa. Revisión sin costo si aceptas la reparación.",
   "a":"Calle Morelos 77, Col. Las Palmas, Tuxpan, Nayarit","ph":"3191110012","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":30,"m":["service"],"places":["at_client"],"slot":60,"cap":2,"dep":0,"hold":60,"refund":1,"h":["08:00","18:00",[0]],"cv":"repair","lg":"wrench","plan":"basic","debt":45,"rt":4.7,"to":295,"lat":1,"lng":4,
   "mg":[],
   "sec":[["Electrodomésticos","list",null,[
       ["Revisión a domicilio","Diagnóstico del problema",150,"","","",{"kind":"service","dur":30}],
       ["Reparación de lavadora","Precio estimado, se confirma tras el diagnóstico",350,"washingmachine","popular","",{"kind":"service","dur":90,"pt":"estimated"}],
       ["Reparación de refrigerador","",450,"","","",{"kind":"service","dur":90,"pt":"estimated"}],
       ["Instalación de minisplit","Incluye soporte y 3 m de tubería",1200,"airconditioner","","",{"kind":"service","dur":180}]]],
     ["Plomería y electricidad","list",null,[
       ["Destape de drenaje","",400,"plumber","","",{"kind":"service","dur":60,"pt":"estimated"}],
       ["Falla eléctrica","Revisión y reparación de cortos",300,"electrician","","",{"kind":"service","dur":60,"pt":"estimated"}]]]],
   "xs":[]},

  {"k":"auto","o":12,"n":"Lavado y Taller Express","c":"auto",
   "d":"Lavado, encerado y servicio mecánico rápido. Deja tu auto y te avisamos cuando esté listo.",
   "a":"Blvd. del Mar 520, Col. Costa Azul, Tuxpan, Nayarit","ph":"3191110013","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":20,"m":["service"],"places":["at_business"],"slot":30,"cap":3,"dep":0,"hold":60,"refund":1,"h":["08:00","18:00",[0]],"cv":"carwash","lg":"car","plan":"basic","debt":60,"rt":4.6,"to":780,"lat":2,"lng":4,
   "mg":[],
   "sec":[["Lavado","list",null,[
       ["Lavado exterior","Shampoo, enjuague y secado",80,"carwash","","",{"kind":"service","dur":30}],
       ["Lavado completo","Exterior, interiores y llantas",150,"cardetailing","popular","",{"kind":"service","dur":60}],
       ["Encerado","Cera y brillo de pintura",250,"","","",{"kind":"service","dur":90}]]],
     ["Mecánica","list",null,[
       ["Cambio de aceite y filtro","Incluye aceite sintético",450,"oilchange","","",{"kind":"service","dur":40}],
       ["Afinación menor","Bujías, filtros y revisión",950,"","","",{"kind":"service","dur":120,"pt":"estimated"}],
       ["Alineación y balanceo","",480,"","","",{"kind":"service","dur":60}],
       ["Revisión de frenos","",200,"","","",{"kind":"service","dur":40}]]]],
   "xs":[]},

  {"k":"contable","o":13,"n":"Despacho Contable Hernández","c":"professional",
   "d":"Contabilidad, impuestos y asesoría legal para personas y pequeños negocios. Atención con cita.",
   "a":"Calle Hidalgo 301, Col. Centro, Tuxpan, Nayarit","ph":"3191110014","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":15,"m":["service"],"places":["at_business"],"slot":60,"cap":1,"dep":0,"hold":60,"refund":1,"h":["09:00","17:00",[0,6]],"cv":"","lg":"briefcase","plan":"free","debt":0,"rt":4.8,"to":210,"lat":3,"lng":4,
   "mg":[],
   "sec":[["Asesoría","list",null,[
       ["Asesoría fiscal inicial","Resolvemos tus dudas de SAT e impuestos",400,"","","",{"kind":"service","dur":45}],
       ["Asesoría legal","Consulta con abogado",600,"","","",{"kind":"service","dur":60}]]],
     ["Trámites","list",null,[
       ["Alta en el RFC","Inscripción y primera firma electrónica",500,"","","",{"kind":"service","dur":40}],
       ["Declaración anual persona física","El precio final depende de tus ingresos",800,"","","",{"kind":"service","dur":60,"pt":"estimated"}],
       ["Contabilidad mensual","Cotización según movimientos del negocio",1500,"","","",{"kind":"service","dur":60,"pt":"estimated"}],
       ["Elaboración de contrato","",900,"","","",{"kind":"service","dur":90,"pt":"estimated"}]]]],
   "xs":[]},

  {"k":"academia","o":14,"n":"Academia de Inglés Bright","c":"education",
   "d":"Clases de inglés, regularización y computación para niños, jóvenes y adultos. Grupos pequeños.",
   "a":"Calle Juárez 190, Col. Los Pinos, Tuxpan, Nayarit","ph":"3191110015","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":15,"m":["service"],"places":["at_business"],"slot":60,"cap":8,"dep":0,"hold":60,"refund":1,"h":["15:00","20:00",[0]],"cv":"classroom","lg":"book","plan":"basic","debt":30,"rt":4.9,"to":350,"lat":4,"lng":0,
   "mg":[],
   "sec":[["Inglés","list",null,[
       ["Clase muestra gratuita","Conoce el método y define tu nivel",0,"","new","",{"kind":"service","dur":45}],
       ["Clase individual de inglés","Una hora con maestro certificado",250,"englishclass","","",{"kind":"service","dur":60}],
       ["Clase grupal de inglés","Grupos de máximo 8 alumnos",120,"","popular","",{"kind":"service","dur":60}],
       ["Preparación para TOEFL","",350,"","","",{"kind":"service","dur":90}]]],
     ["Otras materias","list",null,[
       ["Regularización de matemáticas","Primaria y secundaria",200,"mathtutor","","",{"kind":"service","dur":60}],
       ["Computación básica","Office e internet",180,"","","",{"kind":"service","dur":90}],
       ["Clase de guitarra","Principiantes",220,"guitarlesson","","",{"kind":"service","dur":60}]]]],
   "xs":[]},

  {"k":"foto","o":15,"n":"Foto Estudio Luz","c":"services",
   "d":"Sesiones de fotografía en estudio, retratos familiares, graduaciones y eventos. Entrega digital en 3 días.",
   "a":"Av. Juárez 15, Col. Centro, Tuxpan, Nayarit","ph":"3191110016","st":"active","open":true,"auto":true,
   "dc":0,"mo":0,"prep":15,"m":["service"],"places":["at_business","at_client"],"slot":60,"cap":1,"dep":150,"hold":240,"refund":3,"h":["10:00","19:00",[0,1]],"cv":"photostudio","lg":"camera","plan":"premium","debt":110,"rt":4.9,"to":180,"lat":0,"lng":1,
   "mg":[],
   "sec":[["Sesiones","grid",null,[
       ["Sesión individual","Una hora en estudio, 10 fotos editadas",600,"portrait","popular","",{"kind":"service","dur":60}],
       ["Sesión familiar","Hasta 6 personas, 15 fotos editadas",950,"familyportrait","","",{"kind":"service","dur":90}],
       ["Fotos infantiles y pasaporte","",120,"","","",{"kind":"service","dur":20}],
       ["Sesión de graduación","Estudio o exterior",1200,"graduation","","",{"kind":"service","dur":120}]]],
     ["Eventos","list",null,[
       ["Cobertura de evento","XV años, bodas y bautizos. Cotización según duración",3500,"weddingphotography","","",{"kind":"service","dur":240,"pt":"estimated"}]]]],
   "xs":[]},

  {"k":"rinconcito","o":16,"n":"Variedades El Rinconcito","c":"other",
   "d":"De todo un poco: velas, pilas, termos, sombrillas y detalles para regalar.",
   "a":"Calle Zaragoza 12, Col. Reforma, Tuxpan, Nayarit","ph":"3191110017","st":"inactive","open":false,"auto":false,
   "dc":20,"mo":0,"prep":20,"m":["delivery"],"h":["10:00","19:00",[0]],"cv":"","lg":"","plan":"free","debt":0,"rt":4.1,"to":95,"lat":1,"lng":0,
   "mg":[],
   "sec":[["Variedades","list",null,[
       ["Vela aromática","Aroma lavanda",65,"candle","","",{}],
       ["Pilas AA (4 piezas)","",48,"","","",{}],
       ["Encendedor","",18,"","","",{}],
       ["Bolsa de regalo mediana","",20,"","","",{}],
       ["Termo de acero 600 ml","",189,"thermos","","",{}],
       ["Paraguas plegable","",130,"umbrella","","",{}]]]],
   "xs":[]},

  {"k":"pizzeria","o":17,"n":"Pizzería Don Marco","c":"food",
   "d":"Pizza artesanal con masa madre y horno de leña. Tamaños familiares, extras a tu gusto y entrega caliente.",
   "a":"Calle Hidalgo 402, Col. Centro, Tuxpan, Nayarit","ph":"3191110018","st":"active","open":true,"auto":true,
   "dc":30,"mo":150,"prep":30,"m":["delivery","pickup"],"h":["14:00","23:00",[1]],"cv":"pizza","lg":"pizza","plan":"premium","debt":540,"rt":4.6,"to":920,"lat":2,"lng":1,
   "mg":[["Tamaño de pizza","Tamaño pizza",1,1,[["Chica (6 rebanadas)",0],["Mediana (8 rebanadas)",50],["Grande (10 rebanadas)",95],["Familiar (12 rebanadas)",140]]],
         ["Tipo de orilla","Orilla",0,1,[["Orilla normal",0],["Orilla rellena de queso",35]]],
         ["Ingredientes extra","Extras pizza",0,4,[["Pepperoni",25],["Champiñones",18],["Jamón",20],["Piña",15],["Aceitunas",15],["Queso extra",30]]],
         ["Salsa para alitas","Salsa alitas",1,1,[["BBQ",0],["Búfalo",0],["Mango habanero",0]]]],
   "sec":[["Pizzas","list",null,[
       ["Pizza Margarita","Salsa de tomate, mozzarella y albahaca",169,"pizza","popular,vegetarian,contains_dairy","Tamaño de pizza,Tipo de orilla,Ingredientes extra",{}],
       ["Pizza de pepperoni","Mozzarella y pepperoni crujiente",189,"pepperonipizza","popular,contains_dairy","Tamaño de pizza,Tipo de orilla,Ingredientes extra",{}],
       ["Pizza hawaiana","Jamón y piña",189,"","contains_dairy","Tamaño de pizza,Tipo de orilla,Ingredientes extra",{}],
       ["Pizza cuatro quesos","Mozzarella, parmesano, gorgonzola y provolone",219,"cheesepizza","vegetarian,contains_dairy","Tamaño de pizza,Tipo de orilla,Ingredientes extra",{"cmp":239}],
       ["Pizza mexicana","Chorizo, jalapeño, cebolla y frijoles",209,"","spicy,contains_dairy","Tamaño de pizza,Tipo de orilla,Ingredientes extra",{}]]],
     ["Entradas","grid",null,[
       ["Alitas (6 piezas)","Con aderezo ranch",95,"chickenwings","spicy","Salsa para alitas",{}],
       ["Alitas (12 piezas)","Con aderezo ranch",175,"","spicy","Salsa para alitas",{}],
       ["Pan de ajo","Con queso gratinado",55,"garlicbread","vegetarian,contains_dairy","",{"so":true}]]],
     ["Bebidas","grid",null,[
       ["Refresco 600 ml","Cola, naranja o limón",28,"","","",{}],
       ["Limonada natural 1 L","",45,"lemonade","vegan","",{}]]],
     ["Postres","list",null,[
       ["Tiramisú","Receta italiana",72,"tiramisu","contains_dairy","",{}]]]],
   "xs":[["Pizza de pepperoni","¿Algo más para la mesa?","grid",[["Alitas (6 piezas)",85],["Pan de ajo",null],["Limonada natural 1 L",null]]]]}
  ]$j$::jsonb;

  b jsonb; sec jsonb; p jsonb; g jsonb; o jsonb; xs jsonb; it jsonb; gname text;
  v_bid uuid; v_sid uuid; v_pid uuid; v_gid uuid; v_xid uuid; v_idx int := 0;
  v_pos int; v_ppos int; v_opts jsonb; v_bk text; v_modes text[]; v_places text[];
  v_lat numeric; v_lng numeric; v_ownerid uuid;
BEGIN
  FOR b IN SELECT * FROM jsonb_array_elements(data) LOOP
    v_idx := v_idx + 1;
    v_bk := b->>'k';
    v_bid := gen_random_uuid();
    v_ownerid := pg_temp.uid('b', (b->>'o')::int);
    v_modes := ARRAY(SELECT jsonb_array_elements_text(b->'m'));
    v_places := CASE WHEN b ? 'places' THEN ARRAY(SELECT jsonb_array_elements_text(b->'places')) ELSE ARRAY['at_business'] END;
    v_lat := round(21.9561 + ((b->>'lat')::int - 2) * 0.0032 + v_idx * 0.00021, 6);
    v_lng := round(-105.2480 + ((b->>'lng')::int - 2) * 0.0032 - v_idx * 0.00017, 6);

    INSERT INTO public.businesses (
      id, "ownerId", name, description, category, address, location, phone, "logoUrl", "coverUrl",
      "isOpen", "deliveryCost", plan, "platformFee", "weeklyDebt", status, rating, "totalOrders",
      "autoAssignDrivers", "autoAssignIndependents", timezone, "openingHours", "autoSchedule",
      "prepTimeMinutes", "minOrder", delivery_min_vehicle, fulfillment_modes, service_places,
      service_slot_minutes, service_capacity, deposit_amount, deposit_hold_minutes, deposit_refund_days,
      "paymentDeadline", "createdAt")
    VALUES (
      v_bid, v_ownerid, b->>'n', b->>'d', b->>'c', b->>'a', jsonb_build_object('lat', v_lat, 'lng', v_lng),
      b->>'ph',
      CASE WHEN b->>'lg' <> '' THEN pg_temp.img(b->>'lg', 300, 300) END,
      CASE WHEN b->>'cv' <> '' THEN pg_temp.img(b->>'cv', 1200, 600) END,
      (b->>'open')::boolean, (b->>'dc')::numeric, b->>'plan',
      CASE WHEN 'service' = ANY (v_modes) THEN 0 ELSE 4 END, (b->>'debt')::numeric, b->>'st',
      (b->>'rt')::numeric, (b->>'to')::int,
      (b->>'k') IN ('taqueria', 'pizzeria'), (b->>'k') IN ('pizzeria'), 'America/Mazatlan',
      pg_temp.hrs(b->'h'->>0, b->'h'->>1, ARRAY(SELECT jsonb_array_elements_text(b->'h'->2)::int)),
      (b->>'auto')::boolean, (b->>'prep')::int, (b->>'mo')::numeric, b->>'min_vehicle', v_modes, v_places,
      COALESCE((b->>'slot')::int, 60), COALESCE((b->>'cap')::int, 1), COALESCE((b->>'dep')::numeric, 0),
      COALESCE((b->>'hold')::int, 60), COALESCE((b->>'refund')::int, 1),
      CASE WHEN (b->>'debt')::numeric > 0 THEN date_trunc('week', now()) + interval '7 days' END,
      now() - ((300 - v_idx * 9) || ' days')::interval);

    INSERT INTO tb VALUES (v_bk, v_bid, (b->>'o')::int);

    -- Datos de cobro del negocio (para el corte semanal)
    INSERT INTO public.business_payment_info (business_id, bank_name, account_holder, clabe, notes)
    VALUES (v_bid, (ARRAY['BBVA','Banorte','Santander','HSBC','Banco Azteca'])[1 + v_idx % 5],
            (SELECT name FROM public.users WHERE id = v_ownerid),
            '0121' || lpad((v_idx * 7919)::text, 14, '0'), 'Cuenta personal del titular');

    -- Grupos de extras
    FOR g IN SELECT * FROM jsonb_array_elements(b->'mg') LOOP
      v_gid := gen_random_uuid();
      INSERT INTO public.modifier_groups (id, business_id, name, internal_name, min_selectable, max_selectable)
      VALUES (v_gid, v_bid, g->>0, g->>1, (g->>2)::int, (g->>3)::int);
      INSERT INTO public.modifier_options (modifier_group_id, name, extra_price)
      SELECT v_gid, e->>0, (e->>1)::numeric FROM jsonb_array_elements(g->4) e;
      INSERT INTO tg VALUES (v_bk, g->>0, v_gid);
    END LOOP;

    -- Secciones y productos
    v_pos := 0; v_ppos := 0;
    FOR sec IN SELECT * FROM jsonb_array_elements(b->'sec') LOOP
      v_pos := v_pos + 1;
      v_sid := gen_random_uuid();
      INSERT INTO public.sections (id, business_id, name, position, visualization_type, schedule)
      VALUES (v_sid, v_bid, sec->>0, v_pos, (sec->>1)::public.section_visualization_type,
              CASE WHEN jsonb_typeof(sec->2) = 'object' THEN sec->2 END);
      FOR p IN SELECT * FROM jsonb_array_elements(sec->3) LOOP
        v_ppos := v_ppos + 1;
        v_pid := gen_random_uuid();
        o := p->6;
        INSERT INTO public.products (
          id, business_id, name, description, price, image_url, is_available, position, sold_out_until,
          max_per_order, tags, compare_at_price, calories, kind, price_type, duration_minutes)
        VALUES (
          v_pid, v_bid, p->>0, NULLIF(p->>1, ''), (p->>2)::numeric,
          CASE WHEN p->>3 <> '' THEN pg_temp.img(p->>3, 800, 600) END,
          NOT COALESCE((o->>'off')::boolean, false), v_ppos,
          CASE WHEN COALESCE((o->>'so')::boolean, false) THEN date_trunc('day', now() AT TIME ZONE 'America/Mazatlan') + interval '1 day' END,
          (o->>'max')::int,
          CASE WHEN p->>4 = '' THEN '{}'::text[] ELSE string_to_array(p->>4, ',') END,
          (o->>'cmp')::numeric, (o->>'cal')::int,
          COALESCE(o->>'kind', 'product'), COALESCE(o->>'pt', 'fixed'), (o->>'dur')::int);
        INSERT INTO public.product_sections (product_id, section_id) VALUES (v_pid, v_sid);
        INSERT INTO tp VALUES (v_bk, p->>0, v_pid, (p->>2)::numeric, COALESCE(o->>'kind', 'product'),
                               COALESCE(o->>'pt', 'fixed'), (o->>'dur')::int);
        IF p->>5 <> '' THEN
          FOREACH gname IN ARRAY string_to_array(p->>5, ',') LOOP
            INSERT INTO public.product_modifiers (product_id, modifier_group_id)
            SELECT v_pid, id FROM tg WHERE bk = v_bk AND name = gname;
          END LOOP;
        END IF;
      END LOOP;
    END LOOP;

    -- Ventas cruzadas
    v_pos := 0;
    FOR xs IN SELECT * FROM jsonb_array_elements(b->'xs') LOOP
      v_pos := v_pos + 1;
      v_xid := gen_random_uuid();
      INSERT INTO public.product_cross_sell_groups (id, origin_product_id, name, position, visualization_type)
      SELECT v_xid, id, xs->>1, v_pos, (xs->>2)::public.section_visualization_type
      FROM tp WHERE bk = v_bk AND name = xs->>0;
      v_ppos := 0;
      FOR it IN SELECT * FROM jsonb_array_elements(xs->3) LOOP
        v_ppos := v_ppos + 1;
        INSERT INTO public.product_cross_sell_items (group_id, suggested_product_id, override_price, position)
        SELECT v_xid, id, NULLIF(it->>1, 'null')::numeric, v_ppos FROM tp WHERE bk = v_bk AND name = it->>0;
      END LOOP;
    END LOOP;
  END LOOP;

  -- El dueño con dos negocios entra con la taquería activa
  UPDATE public.users SET last_active_business_id = (SELECT id::text FROM tb WHERE k = 'taqueria')
  WHERE id = pg_temp.uid('b', 1);
END $biz$;

-- Clientes favoritos
INSERT INTO public.business_favorites (user_id, business_id)
SELECT pg_temp.uid('c', c), id FROM tb, (VALUES
  (2,'taqueria'),(2,'cafe'),(2,'pizzeria'),(2,'panaderia'),(2,'belleza'),
  (3,'taqueria'),(3,'farmacia'),(3,'mascotas'),
  (4,'belleza'),(4,'dental'),(4,'foto'),(4,'auto')) f(c, k) WHERE tb.k = f.k;

-- ------------------------------------------------------------------------------------------
-- 4. REPARTIDORES: vehículos, disponibilidad y vínculos con negocios
--    1 independiente (moto, en línea) · 2 propio de la taquería y la pizzería · 3 recién registrado
--    (sin vehículo) · 4 con invitación pendiente · 5 de fletes (camioneta y van) · 6 con vínculo
--    pausado · 7 suspendido
-- ------------------------------------------------------------------------------------------
INSERT INTO public.driver_vehicles (driver_id, type, brand, model, color, plate, photo_url, is_active) VALUES
  (pg_temp.uid('d', 1), 'motorcycle', 'Italika',  'FT150',    'Rojo',   'NYA-12-34', pg_temp.img('motorcycle', 600, 400), true),
  (pg_temp.uid('d', 1), 'bicycle',    'Benotto',  'Montaña',  'Negro',  NULL,        NULL,                                false),
  (pg_temp.uid('d', 2), 'car',        'Nissan',   'Tsuru',    'Blanco', 'NYB-45-67', pg_temp.img('sedan', 600, 400),      true),
  (pg_temp.uid('d', 4), 'bicycle',    'Vurtu',    'Urbana',   'Azul',   NULL,        NULL,                                true),
  (pg_temp.uid('d', 5), 'pickup',     'Ford',     'F-150',    'Gris',   'NYC-89-01', pg_temp.img('pickuptruck', 600, 400), true),
  (pg_temp.uid('d', 5), 'van',        'Nissan',   'Urvan',    'Blanco', 'NYC-23-45', pg_temp.img('van', 600, 400),         false),
  (pg_temp.uid('d', 6), 'motorcycle', 'Honda',    'Cargo 150','Negro',  'NYD-67-89', NULL,                                true),
  (pg_temp.uid('d', 7), 'motorcycle', 'Yamaha',   'YBR125',   'Azul',   'NYE-01-23', NULL,                                true);

INSERT INTO public.driver_availability (driver_id, is_online, independent_mode, independent_max_orders) VALUES
  (pg_temp.uid('d', 1), true,  true,  2),
  (pg_temp.uid('d', 2), true,  false, 1),
  (pg_temp.uid('d', 4), false, true,  1),
  (pg_temp.uid('d', 5), true,  true,  1),
  (pg_temp.uid('d', 6), false, false, 1);

INSERT INTO public.driver_presence (driver_id, last_seen_at) VALUES
  (pg_temp.uid('d', 1), now()), (pg_temp.uid('d', 2), now()), (pg_temp.uid('d', 5), now());

INSERT INTO public.business_drivers (business_id, driver_id, status, accepted_at, paused, schedule, max_active_orders)
SELECT tb.id, pg_temp.uid('d', d), st, CASE WHEN st = 'active' THEN now() - interval '40 days' END, paused,
       sch::jsonb, mx
FROM (VALUES
  ('taqueria', 2, 'active',  false, '{"days":[0,1,2,3,4,5,6],"start":"17:00","end":"01:00"}', 2),
  ('pizzeria', 2, 'active',  false, NULL,                                                      2),
  ('taqueria', 4, 'pending', false, NULL,                                                      1),
  ('cafe',     6, 'active',  true,  '{"days":[1,2,3,4,5],"start":"07:00","end":"15:00"}',      1)
) AS t(k, d, st, paused, sch, mx) JOIN tb ON tb.k = t.k;

-- ------------------------------------------------------------------------------------------
-- 5. PEDIDOS: delivery, pickup, citas y mandados en todos los estados
--    Clientes: nue 1 · fre 2 · act 3 · cit 4 · can 5 · sus 6
--    Repartidores: ind 1 · pro 2 · fle 5
--    Producto: [nombre, cantidad, [[extra, precio]], nota]
-- ------------------------------------------------------------------------------------------
-- Es historial: se omite la validación de negocio abierto / pedido mínimo solo durante la carga.
ALTER TABLE public.orders DISABLE TRIGGER orders_check_business;

DO $ord$
DECLARE
  orders jsonb := $j$[
   {"c":"fre","b":"taqueria","s":"pending","ago":4,"exp":40,"n":"Sin cebolla en los tacos, por favor.","it":[["Taco al pastor",4,[["Queso Oaxaca fundido",15]]],["Agua de horchata 1 L",1]]},
   {"c":"act","b":"taqueria","s":"pending","ago":10,"exp":30,"it":[["Costra de pastor",2,[["Roja",0]]],["Orden de guacamole",1],["Coca-Cola de vidrio 500 ml",2]]},
   {"c":"fre","b":"taqueria","s":"pending","ago":6,"exp":35,"f":"pickup","it":[["Taco al pastor",3],["Taco de bistec",3]]},
   {"c":"act","b":"taqueria","s":"accepted","ago":22,"it":[["Gringa clásica",2,[["Verde",0]]],["Taco campechano",3]]},
   {"c":"fre","b":"taqueria","s":"assigned","ago":38,"dr":"pro","it":[["Taco de suadero",5,[["Aguacate en rebanadas",12]]],["Coca-Cola de vidrio 500 ml",1]]},
   {"c":"act","b":"taqueria","s":"in_transit","ago":47,"dr":"ind","it":[["Costra de pastor",2,[["Habanero",0]]],["Flan napolitano",2]]},
   {"c":"fre","b":"taqueria","s":"delivered","ago":150,"dr":"ind","rv":[5,5,"Llegó caliente y rapidísimo, ¡gracias!"],"it":[["Taco al pastor",8],["Agua de jamaica 1 L",1]]},
   {"c":"fre","b":"taqueria","s":"delivered","ago":1560,"dr":"pro","rv":[5,4,null],"it":[["Gringa clásica",3,[["Roja",0]]],["Orden de guacamole",1]]},
   {"c":"act","b":"taqueria","s":"delivered","ago":2950,"dr":"ind","rv":[4,5,"Muy buen sabor, tardó un poco."],"it":[["Taco de bistec",4],["Taco al pastor",4],["Agua de horchata 1 L",1]]},
   {"c":"fre","b":"taqueria","s":"delivered","ago":5800,"dr":"pro","rv":[5,5,null],"it":[["Volcán de suadero",3,[["Verde",0]]],["Flan napolitano",2]]},
   {"c":"can","b":"taqueria","s":"delivered","ago":7300,"dr":"ind","rv":[3,4,"Faltó una salsa."],"it":[["Taco de suadero",6]]},
   {"c":"can","b":"taqueria","s":"cancelled","ago":180,"by":"client","why":"Me equivoqué de dirección.","it":[["Taco al pastor",3]]},
   {"c":"can","b":"taqueria","s":"cancelled","ago":3300,"by":"business","why":"Producto agotado","it":[["Costra de pastor",4,[["Roja",0]]]]},
   {"c":"can","b":"taqueria","s":"cancelled","ago":260,"by":"system","why":"El negocio no respondió a tiempo","it":[["Taco al pastor",5],["Coca-Cola de vidrio 500 ml",2]]},

   {"c":"act","b":"cafe","s":"accepted","ago":15,"f":"pickup","it":[["Latte",2,[["Mediano",8],["Avena",10]]],["Galleta de avena",2]]},
   {"c":"fre","b":"cafe","s":"delivered","ago":600,"dr":"ind","rv":[5,5,"El mejor latte del pueblo"],"it":[["Chilaquiles verdes",1],["Cold brew",1,[["Grande",15]]]]},
   {"c":"can","b":"cafe","s":"delivered","ago":2000,"f":"pickup","rv":[4,null,null],"it":[["Capuchino",1,[["Chico",0]]],["Pastel de zanahoria (rebanada)",1]]},

   {"c":"act","b":"pizzeria","s":"delivered","ago":900,"dr":"ind","rv":[5,4,"Pizza calientita y bien cargada"],"it":[["Pizza de pepperoni",1,[["Grande (10 rebanadas)",95],["Orilla rellena de queso",35]]],["Alitas (6 piezas)",1,[["BBQ",0]]]]},
   {"c":"fre","b":"pizzeria","s":"accepted","ago":20,"it":[["Pizza Margarita",1,[["Familiar (12 rebanadas)",140],["Champiñones",18]]],["Limonada natural 1 L",1]]},
   {"c":"fre","b":"pizzeria","s":"delivered","ago":4300,"dr":"pro","rv":[4,4,null],"it":[["Pizza de pepperoni",2,[["Mediana (8 rebanadas)",50]]]]},

   {"c":"fre","b":"abarrotes","s":"delivered","ago":2900,"dr":"ind","rv":[5,5,null],"it":[["Leche entera 1 L",3],["Huevo blanco 12 piezas",1],["Frijol negro 1 kg",2],["Refresco de cola 2 L",1]]},
   {"c":"act","b":"abarrotes","s":"pending","ago":8,"exp":38,"it":[["Papas fritas 45 g",4],["Refresco de cola 2 L",2]]},
   {"c":"can","b":"farmacia","s":"delivered","ago":1300,"dr":"ind","rv":[5,5,"Atención muy amable"],"it":[["Paracetamol 500 mg (20 tabletas)",1],["Suero oral sabor manzana",2]]},
   {"c":"fre","b":"panaderia","s":"delivered","ago":3000,"f":"pickup","rv":[5,null,"El pan, delicioso"],"it":[["Concha",6],["Bolillo",10]]},
   {"c":"fre","b":"mascotas","s":"delivered","ago":4000,"dr":"ind","rv":[5,5,null],"it":[["Croquetas adulto 4 kg",1],["Juguete de cuerda",1]]},
   {"c":"act","b":"tienda","s":"delivered","ago":5000,"dr":"ind","rv":[4,4,null],"it":[["Audífonos Bluetooth",1],["Taza personalizada",1]]},
   {"c":"can","b":"ferreteria","s":"delivered","ago":20000,"dr":"ind","it":[["Cemento gris 50 kg",4]]},

   {"c":"cit","b":"belleza","s":"pending","ago":300,"at":[2,"10:00"],"pl":"at_business","it":[["Corte y arreglo de barba",1]]},
   {"c":"cit","b":"belleza","s":"accepted","ago":1500,"at":[1,"11:30"],"pl":"at_business","it":[["Manicure en gel",1]]},
   {"c":"cit","b":"belleza","s":"delivered","ago":5200,"at":[-3,"16:00"],"pl":"at_business","rv":[5,null,"Excelente corte, muy puntuales"],"it":[["Corte de caballero",1]]},
   {"c":"cit","b":"belleza","s":"cancelled","ago":8000,"at":[-5,"12:00"],"pl":"at_business","by":"client","why":"No puedo asistir, surgió un imprevisto","it":[["Tinte completo",1]]},
   {"c":"cit","b":"belleza","s":"cancelled","ago":13500,"at":[-9,"13:00"],"pl":"at_business","by":"business","why":"El cliente no se presentó","ns":true,"it":[["Corte de caballero",1]]},
   {"c":"cit","b":"dental","s":"accepted","ago":2000,"at":[3,"09:30"],"pl":"at_business","it":[["Limpieza dental",1]]},
   {"c":"fre","b":"reparaciones","s":"pending","ago":120,"at":[2,"12:00"],"pl":"at_client","it":[["Reparación de lavadora",1]]},
   {"c":"act","b":"auto","s":"delivered","ago":3500,"at":[-2,"10:00"],"pl":"at_business","rv":[5,null,null],"it":[["Lavado completo",1]]},
   {"c":"fre","b":"contable","s":"accepted","ago":600,"at":[4,"11:00"],"pl":"at_business","it":[["Asesoría fiscal inicial",1]]},
   {"c":"cit","b":"foto","s":"delivered","ago":17500,"at":[-12,"11:00"],"pl":"at_business","rv":[2,null,"No me entregaron las fotos en el plazo acordado"],"it":[["Sesión individual",1]]},
   {"c":"act","b":"academia","s":"pending","ago":90,"at":[3,"18:00"],"pl":"at_business","it":[["Clase grupal de inglés",1]]}
  ]$j$::jsonb;

  errands jsonb := $j$[
   {"c":"act","s":"pending","ago":12,"t":"simple","d":"Comprar un medicamento en la farmacia y llevarlo a mi casa. Receta incluida en la bolsa de la puerta.","pk":"Farmacia San Rafael, Av. Juárez 330, Centro","pay":"driver_advances","adv":180,"fee":35},
   {"c":"fre","s":"delivered","ago":3000,"dr":"ind","t":"document","d":"Recoger un acta de nacimiento en el Ayuntamiento y entregarla en mi domicilio.","pk":"Palacio Municipal de Tuxpan, Calle Hidalgo s/n","pay":"driver_picks_up","adv":0,"fee":45,"rv":[null,5,"Muy amable y rápido"]},
   {"c":"act","s":"in_transit","ago":55,"dr":"fle","t":"freight","d":"Llevar un sillón de tres plazas y un refrigerador del centro a mi casa nueva.","pk":"Calle Allende 45, Centro","pay":"driver_picks_up","adv":0,"fee":250,"minv":"pickup"}
  ]$j$::jsonb;

  o jsonb; it jsonb; m jsonb;
  v_cl uuid; v_biz public.businesses; v_prod record; v_oid uuid; v_sub numeric; v_mods numeric;
  v_created timestamptz; v_status text; v_drv uuid; v_dtype text; v_fulf text; v_addr text; v_loc jsonb;
  v_dc numeric; v_dep numeric; v_at timestamptz; v_day date; v_dir int; v_est boolean; v_dur int; v_vehicle uuid;
  v_client_name text; v_client_phone text;
BEGIN
  FOR o IN SELECT * FROM jsonb_array_elements(orders) LOOP
    v_cl := pg_temp.uid('c', CASE o->>'c' WHEN 'nue' THEN 1 WHEN 'fre' THEN 2 WHEN 'act' THEN 3
                                          WHEN 'cit' THEN 4 WHEN 'can' THEN 5 ELSE 6 END);
    SELECT b.* INTO v_biz FROM public.businesses b JOIN tb ON tb.id = b.id WHERE tb.k = o->>'b';
    v_status := o->>'s';
    v_created := now() - ((o->>'ago')::int || ' minutes')::interval;
    v_fulf := COALESCE(o->>'f', CASE WHEN 'service' = ANY (v_biz.fulfillment_modes) THEN 'service' ELSE 'delivery' END);
    v_drv := CASE o->>'dr' WHEN 'ind' THEN pg_temp.uid('d', 1) WHEN 'pro' THEN pg_temp.uid('d', 2)
                           WHEN 'fle' THEN pg_temp.uid('d', 5) END;
    v_dtype := CASE o->>'dr' WHEN 'pro' THEN 'business' WHEN 'ind' THEN 'independent' WHEN 'fle' THEN 'independent' END;
    SELECT name, phone INTO v_client_name, v_client_phone FROM public.users WHERE id = v_cl;

    -- Dirección y costo de envío según cómo se entrega
    v_dc := 0; v_at := NULL; v_dur := NULL; v_est := false;
    IF v_fulf = 'delivery' THEN
      SELECT address, location INTO v_addr, v_loc FROM public.user_addresses WHERE user_id = v_cl AND is_default;
      v_dc := v_biz."deliveryCost";
    ELSIF v_fulf = 'pickup' THEN
      v_addr := 'Recoger en ' || v_biz.name; v_loc := v_biz.location;
    ELSIF o->>'pl' = 'at_client' THEN
      SELECT address, location INTO v_addr, v_loc FROM public.user_addresses WHERE user_id = v_cl AND is_default;
    ELSE
      v_addr := v_biz.address; v_loc := v_biz.location;
    END IF;

    -- Cita: primer día con horario abierto, avanzando o retrocediendo desde el día pedido
    IF v_fulf = 'service' THEN
      v_day := current_date + (o->'at'->>0)::int;
      v_dir := CASE WHEN (o->'at'->>0)::int >= 0 THEN 1 ELSE -1 END;
      WHILE (SELECT (e->>'isClosed')::boolean FROM jsonb_array_elements(v_biz."openingHours") e
             WHERE (e->>'day')::int = extract(dow FROM v_day)::int) LOOP
        v_day := v_day + v_dir;
      END LOOP;
      v_at := (v_day::timestamp + (o->'at'->>1)::time) AT TIME ZONE v_biz.timezone;
    END IF;

    v_sub := 0;
    FOR it IN SELECT * FROM jsonb_array_elements(o->'it') LOOP
      SELECT * INTO v_prod FROM tp WHERE bk = o->>'b' AND name = it->>0;
      IF v_prod.id IS NULL THEN RAISE EXCEPTION 'Producto "%" no existe en %', it->>0, o->>'b'; END IF;
      SELECT COALESCE(sum((x->>1)::numeric), 0) INTO v_mods FROM jsonb_array_elements(COALESCE(it->2, '[]'::jsonb)) x;
      v_sub := v_sub + (v_prod.price + v_mods) * (it->>1)::int;
      IF v_prod.kind = 'service' THEN v_dur := v_prod.dur; v_est := v_prod.price_type = 'estimated'; END IF;
    END LOOP;

    v_dep := CASE WHEN v_fulf = 'service' THEN v_biz.deposit_amount ELSE 0 END;
    SELECT id INTO v_vehicle FROM public.driver_vehicles WHERE driver_id = v_drv AND is_active;

    INSERT INTO public.orders (
      business_id, client_id, driver_id, driver_type, vehicle_id, delivery_address_text, delivery_location,
      subtotal, delivery_cost, platform_fee, total, status, payment_status, notes, client_name, client_phone,
      cancelled_by, cancellation_reason, created_at, updated_at, accepted_at, delivered_at, expires_at,
      fulfillment, scheduled_for, service_place, deposit_amount, deposit_paid_at, deposit_due_at,
      duration_minutes, total_is_estimate, no_show)
    VALUES (
      v_biz.id, v_cl,
      CASE WHEN v_status IN ('assigned', 'in_transit', 'delivered') THEN v_drv END,
      CASE WHEN v_status IN ('assigned', 'in_transit', 'delivered') THEN v_dtype END,
      CASE WHEN v_status IN ('assigned', 'in_transit', 'delivered') THEN v_vehicle END,
      v_addr, v_loc, v_sub, v_dc, CASE WHEN v_fulf = 'delivery' THEN 4 ELSE 0 END, v_sub + v_dc,
      v_status, CASE WHEN v_status = 'delivered' THEN 'paid' ELSE 'pending' END, o->>'n', v_client_name, v_client_phone,
      CASE WHEN v_status = 'cancelled' THEN o->>'by' END, CASE WHEN v_status = 'cancelled' THEN o->>'why' END,
      v_created, v_created + interval '2 minutes',
      CASE WHEN v_status IN ('accepted', 'assigned', 'in_transit', 'delivered') THEN v_created + interval '2 minutes' END,
      CASE WHEN v_status = 'delivered' THEN COALESCE(v_at + (COALESCE(v_dur, 0) || ' minutes')::interval, v_created + interval '40 minutes') END,
      CASE WHEN v_status = 'pending' AND v_fulf <> 'service' THEN now() + ((o->>'exp')::int || ' minutes')::interval
           WHEN o->>'by' = 'system' THEN v_created + interval '10 minutes' END,
      v_fulf, v_at, CASE WHEN v_fulf = 'service' THEN o->>'pl' END,
      v_dep,
      CASE WHEN v_dep > 0 AND (v_status IN ('accepted', 'delivered') OR COALESCE((o->>'ns')::boolean, false)) THEN v_created + interval '5 minutes' END,
      CASE WHEN v_dep > 0 AND v_status = 'pending' THEN v_created + (v_biz.deposit_hold_minutes || ' minutes')::interval END,
      v_dur, v_est, COALESCE((o->>'ns')::boolean, false))
    RETURNING id INTO v_oid;

    FOR it IN SELECT * FROM jsonb_array_elements(o->'it') LOOP
      SELECT * INTO v_prod FROM tp WHERE bk = o->>'b' AND name = it->>0;
      INSERT INTO public.order_items (order_id, product_id, quantity, price_at_order, selected_modifiers, product_name, note)
      VALUES (v_oid, v_prod.id, (it->>1)::int, v_prod.price,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('name', x->>0, 'price', (x->>1)::numeric))
                        FROM jsonb_array_elements(it->2) x), '[]'::jsonb), v_prod.name, it->>3);
    END LOOP;

    IF o ? 'rv' THEN
      INSERT INTO public.order_reviews (order_id, client_id, business_id, driver_id, driver_rating, business_rating, comment, created_at)
      VALUES (v_oid, v_cl, v_biz.id, CASE WHEN v_status = 'delivered' THEN v_drv END,
              NULLIF(o->'rv'->>1, 'null')::int, NULLIF(o->'rv'->>0, 'null')::int, o->'rv'->>2,
              v_created + interval '2 hours');
    END IF;
  END LOOP;

  -- Mandados (pedidos sin negocio)
  FOR o IN SELECT * FROM jsonb_array_elements(errands) LOOP
    v_cl := pg_temp.uid('c', CASE o->>'c' WHEN 'fre' THEN 2 ELSE 3 END);
    v_status := o->>'s';
    v_created := now() - ((o->>'ago')::int || ' minutes')::interval;
    v_drv := CASE o->>'dr' WHEN 'ind' THEN pg_temp.uid('d', 1) WHEN 'fle' THEN pg_temp.uid('d', 5) END;
    SELECT address, location INTO v_addr, v_loc FROM public.user_addresses WHERE user_id = v_cl AND is_default;
    SELECT name, phone INTO v_client_name, v_client_phone FROM public.users WHERE id = v_cl;
    SELECT id INTO v_vehicle FROM public.driver_vehicles WHERE driver_id = v_drv AND is_active;

    INSERT INTO public.orders (
      business_id, client_id, driver_id, driver_type, vehicle_id, delivery_address_text, delivery_location,
      subtotal, delivery_cost, platform_fee, total, status, payment_status, client_name, client_phone,
      created_at, updated_at, accepted_at, delivered_at, expires_at, kind, errand_type, errand_description,
      pickup_address, pickup_location, errand_payment, min_vehicle)
    VALUES (
      NULL, v_cl, CASE WHEN v_status <> 'pending' THEN v_drv END,
      CASE WHEN v_status <> 'pending' THEN 'independent' END, CASE WHEN v_status <> 'pending' THEN v_vehicle END,
      v_addr, v_loc, (o->>'adv')::numeric, (o->>'fee')::numeric, 0, (o->>'adv')::numeric + (o->>'fee')::numeric,
      v_status, CASE WHEN v_status = 'delivered' THEN 'paid' ELSE 'pending' END, v_client_name, v_client_phone,
      v_created, v_created + interval '2 minutes',
      CASE WHEN v_status <> 'pending' THEN v_created + interval '2 minutes' END,
      CASE WHEN v_status = 'delivered' THEN v_created + interval '50 minutes' END,
      CASE WHEN v_status = 'pending' THEN now() + interval '25 minutes' END,
      'errand', o->>'t', o->>'d', o->>'pk', '{"lat":21.9568,"lng":-105.2475}'::jsonb, o->>'pay', o->>'minv')
    RETURNING id INTO v_oid;

    IF o ? 'rv' THEN
      INSERT INTO public.order_reviews (order_id, client_id, business_id, driver_id, driver_rating, comment, created_at)
      VALUES (v_oid, v_cl, NULL, v_drv, (o->'rv'->>1)::int, o->'rv'->>2, v_created + interval '2 hours');
    END IF;
  END LOOP;
END $ord$;

ALTER TABLE public.orders ENABLE TRIGGER orders_check_business;

-- Incidencia reportada por un repartidor en un pedido entregado
INSERT INTO public.order_incidents (order_id, driver_id, kind, note)
SELECT id, driver_id, 'business_delay', 'El negocio tardó 15 minutos en tener listo el pedido.'
FROM public.orders WHERE status = 'delivered' AND driver_id = pg_temp.uid('d', 1) AND kind = 'business'
ORDER BY created_at DESC LIMIT 1;

-- ------------------------------------------------------------------------------------------
-- 6. NOTIFICACIONES (algunas sin leer) y liquidaciones semanales de repartidores
-- ------------------------------------------------------------------------------------------
INSERT INTO public.user_notifications (user_id, type, title, body, data, read_at, created_at) VALUES
  (pg_temp.uid('c', 2), 'order_status', 'Pedido en camino',        'Tu pedido de Taquería El Trompo Loco va en camino.', '{"type":"order_status"}', NULL,                     now() - interval '30 minutes'),
  (pg_temp.uid('c', 2), 'order_status', 'Pedido entregado',        'Disfruta tu pedido. ¿Nos cuentas qué tal estuvo?',    '{"type":"order_status"}', now() - interval '2 hours', now() - interval '3 hours'),
  (pg_temp.uid('c', 3), 'order_status', 'Pedido aceptado',         'Taquería El Trompo Loco aceptó tu pedido.',          '{"type":"order_status"}', NULL,                     now() - interval '20 minutes'),
  (pg_temp.uid('c', 4), 'service',      'Cita confirmada',         'Barbería y Salón Estilo confirmó tu cita.',          '{"type":"service"}',      NULL,                     now() - interval '1 day'),
  (pg_temp.uid('d', 1), 'offer',        'Nuevo pedido disponible', 'Hay un pedido cerca de ti. Tienes 90 segundos.',     '{"type":"offer"}',        NULL,                     now() - interval '10 minutes'),
  (pg_temp.uid('d', 4), 'invitation',   'Invitación de negocio',   'Taquería El Trompo Loco quiere que seas su repartidor.', '{"type":"invitation"}', NULL,                  now() - interval '2 days'),
  (pg_temp.uid('b', 1), 'order_new',    'Nuevo pedido',            'Tienes un pedido nuevo en Taquería El Trompo Loco.', '{"type":"order_new"}',    NULL,                     now() - interval '4 minutes'),
  (pg_temp.uid('b', 1), 'order_new',    'Nuevo pedido',            'Tienes un pedido nuevo en Café Brote.',              '{"type":"order_new"}',    now() - interval '1 hour', now() - interval '15 minutes'),
  (pg_temp.uid('b', 9), 'service',      'Nueva cita solicitada',   'Carlos Mendoza solicitó una cita de corte y barba.', '{"type":"service"}',      NULL,                     now() - interval '5 hours');

INSERT INTO public.driver_settlements (driver_id, week_start, deliveries, amount, receipt_url, status) VALUES
  (pg_temp.uid('d', 1), (date_trunc('week', now()) - interval '7 days')::date,  14, 56.00, pg_temp.img('receipt', 600, 800), 'pending_review'),
  (pg_temp.uid('d', 1), (date_trunc('week', now()) - interval '14 days')::date, 22, 88.00, pg_temp.img('receipt', 600, 800), 'approved'),
  (pg_temp.uid('d', 5), (date_trunc('week', now()) - interval '14 days')::date,  6, 24.00, pg_temp.img('receipt', 600, 800), 'approved'),
  (pg_temp.uid('d', 2), (date_trunc('week', now()) - interval '7 days')::date,   9, 36.00, pg_temp.img('receipt', 600, 800), 'rejected');

-- Reportes de citas para la bandeja del administrador
INSERT INTO public.service_reports (order_id, client_id, business_id, reason, status, admin_note, sanction_amount, created_at, resolved_at)
SELECT o.id, o.client_id, o.business_id,
       CASE WHEN o.scheduled_for < now() - interval '10 days'
            THEN 'No me entregaron las fotos en el plazo acordado y no responden mis mensajes.'
            ELSE 'El servicio no se realizó como se acordó y no me devolvieron el anticipo.' END,
       CASE WHEN o.scheduled_for < now() - interval '10 days' THEN 'open' ELSE 'dismissed' END,
       CASE WHEN o.scheduled_for >= now() - interval '10 days' THEN 'Se revisó con ambas partes: el servicio sí se realizó.' END,
       0, now() - interval '1 day',
       CASE WHEN o.scheduled_for >= now() - interval '10 days' THEN now() - interval '12 hours' END
FROM public.orders o JOIN tb ON tb.id = o.business_id
WHERE o.fulfillment = 'service' AND o.status = 'delivered' AND tb.k IN ('foto', 'belleza');

-- ------------------------------------------------------------------------------------------
-- 7. CONFIGURACIÓN DE ADMINISTRADOR (tarifas y límites de la plataforma, en MXN)
-- ------------------------------------------------------------------------------------------
UPDATE public.platform_settings s SET value = v.value, updated_at = now()
FROM (VALUES
  ('errand_min_fee_simple',        30),   -- tarifa mínima de un mandado simple
  ('errand_min_fee_with_wait',     60),   -- mandado con espera
  ('errand_min_fee_document',      35),   -- documentos
  ('errand_min_fee_freight',      200),   -- fletes
  ('errand_max_advance',          800),   -- tope de dinero que el repartidor adelanta
  ('errand_open_minutes',          30),   -- minutos que un mandado espera repartidor
  ('errand_max_open_per_client',    3),   -- mandados abiertos por cliente
  ('driver_max_vehicles',           3),   -- vehículos registrados por repartidor
  ('service_commission_percent',    8),   -- comisión de Coco por citas (%)
  ('service_commission_fixed',      0),
  ('service_commission_min',       10),   -- comisión mínima por cita
  ('service_min_deposit',          30),   -- anticipo mínimo que puede pedir un negocio
  ('service_cancel_fee_percent',   50),   -- % del anticipo que se pierde al cancelar tarde
  ('service_cancel_grace_minutes', 120),  -- cancelación gratis hasta X minutos antes
  ('service_refund_max_days',       3),   -- días máximos para reembolsar un anticipo
  ('service_refund_report_hours',  48),   -- horas para reportar un servicio no realizado
  ('service_unconfirmed_days',     14),   -- días sin confirmar para contar una falta
  ('service_unconfirmed_limit',     3)    -- faltas antes de suspender las citas
) AS v(key, value) WHERE s.key = v.key;

COMMIT;

-- Resumen de lo creado
SELECT 'usuarios' AS tabla, count(*) AS filas FROM public.users
UNION ALL SELECT 'negocios', count(*) FROM public.businesses
UNION ALL SELECT 'productos', count(*) FROM public.products
UNION ALL SELECT 'pedidos', count(*) FROM public.orders
UNION ALL SELECT 'reseñas', count(*) FROM public.order_reviews
UNION ALL SELECT 'liquidaciones', count(*) FROM public.driver_settlements;
