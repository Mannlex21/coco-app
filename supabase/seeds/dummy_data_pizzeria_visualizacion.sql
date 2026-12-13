-- Pizzería Don Marco: catálogo de pruebas que cubre todas las combinaciones de visualización.
-- Idempotente: borra lo que creó antes (por nombre) y lo vuelve a crear. No toca el catálogo original de la pizzería.
-- Uso: npx supabase db query --remote --yes -f supabase/seeds/dummy_data_pizzeria_visualizacion.sql
DO $seed$
DECLARE
  b uuid := '8b6985bf-b5a3-4e24-857c-3e37d114c186';
  sec jsonb; grp jsonb; prd jsonb; lnk jsonb; o jsonb;
  sid uuid; gid uuid; oid uuid; pid uuid; i int; n text;
  new_sections text[]; new_groups text[]; new_products text[];
BEGIN
  -- ===== Definición =====
  sec := $j$[
   {"n":"Mosaico horizontal","viz":"grid","dir":"horizontal","av":true,"d":"Grid con scroll lateral: con imagen, sin imagen, oferta y etiquetas"},
   {"n":"Mosaico vertical","viz":"grid","dir":"vertical","av":true,"d":"Grid de dos columnas: mezcla de productos con y sin imagen"},
   {"n":"Lista con imagen","viz":"list","dir":"vertical","av":true,"d":"Lista vertical con imagen y modificadores"},
   {"n":"Lista sin imagen","viz":"list","dir":"vertical","av":true,"d":"Lista compacta: productos con la imagen oculta"},
   {"n":"Promociones","viz":"list","dir":"vertical","av":true,"d":"Precios tachados y combos"},
   {"n":"Agotados y límites","viz":"grid","dir":"vertical","av":true,"d":"Sin existencias, pocas piezas y tope por pedido"},
   {"n":"Servicios y precio estimado","viz":"list","dir":"vertical","av":true,"d":"Servicios con duración y productos de precio estimado"},
   {"n":"Solo los lunes por la mañana","viz":"list","dir":"vertical","av":true,"sched":{"days":[1],"start":"06:00","end":"07:00"},"d":"Sección con horario: hoy debe verse cerrada"},
   {"n":"Sección pausada (no se ve)","viz":"list","dir":"vertical","av":false,"d":"Pausada: el cliente no debe verla"}
  ]$j$;

  grp := $j$[
   {"n":"Quitar ingredientes (sin)","min":0,"max":6,"opts":[["Sin cebolla",0],["Sin jitomate",0],["Sin queso",0],["Sin chile",0],["Sin albahaca",0],["Sin orégano",0]]},
   {"n":"Término de la masa","min":1,"max":1,"opts":[["Delgada y crujiente",0],["Gruesa y suave",10]]},
   {"n":"Elige 2 sabores (media y media)","min":2,"max":2,"opts":[["Mitad pepperoni",0],["Mitad hawaiana",10],["Mitad mexicana",20],["Mitad margarita",0],["Mitad cuatro quesos",25]]},
   {"n":"Aderezos","min":0,"max":3,"opts":[["Ranch",8],["Chipotle",8],["Cheddar",12],["Cilantro limón",8],["Sin aderezo",0,false]]},
   {"n":"Acompañamiento obligatorio","min":1,"max":3,"opts":[["Papas",30],["Ensalada",25],["Aros de cebolla",35]]},
   {"n":"Grupo no disponible","min":0,"max":1,"av":false,"opts":[["Opción oculta",5]]}
  ]$j$;

  prd := $j$[
   {"n":"Pizza personalizada","d":"Arma tu pizza: tamaño, orilla, ingredientes extra y hasta quita lo que no te guste. Prueba de modificadores combinados con nota para la cocina.","p":199,"img":"Pizza de pepperoni","show":true,"note":true,"tags":["popular"],"cal":720,"sec":["Mosaico horizontal","Lista con imagen"],"mods":["Tamaño de pizza","Término de la masa","Tipo de orilla","Ingredientes extra","Quitar ingredientes (sin)"]},
   {"n":"Media y media","d":"Dos sabores en una sola pizza. El cliente debe elegir exactamente 2.","p":209,"img":"Pizza Margarita","show":true,"tags":["new"],"sec":["Mosaico horizontal","Lista con imagen"],"mods":["Tamaño de pizza","Elige 2 sabores (media y media)"]},
   {"n":"Pizza vegana de verduras","d":"Sin lácteos ni gluten.","p":225,"cmp":249,"img":"Pizza cuatro quesos","show":true,"tags":["vegan","gluten_free","new"],"cal":610,"sec":["Mosaico horizontal","Promociones"],"mods":["Tamaño de pizza","Quitar ingredientes (sin)"]},
   {"n":"Pizza de la casa sin foto","d":"Imagen oculta a propósito en grid horizontal.","p":189,"show":false,"sec":["Mosaico horizontal","Lista sin imagen"],"mods":["Tamaño de pizza","Quitar ingredientes (sin)"]},
   {"n":"Calzone","p":99,"img":"Pan de ajo","show":true,"tags":["contains_dairy"],"sec":["Mosaico vertical"]},
   {"n":"Dip de aderezos","d":"Grupo opcional con una opción agotada.","p":15,"img":"Alitas (6 piezas)","show":true,"sec":["Mosaico vertical"],"mods":["Aderezos"]},
   {"n":"Palitos de queso","d":"Producto sin modificadores y sin imagen.","p":65,"show":true,"tags":["vegetarian","contains_dairy"],"sec":["Mosaico vertical","Lista sin imagen"]},
   {"n":"Combo Don Marco (nombre muy largo para probar el recorte en tarjetas)","d":"Pizza mediana + 2 refrescos + acompañamiento. Descripción larga para revisar cómo se corta el texto en la tarjeta y en el detalle: masa artesanal, salsa de la casa, queso mozzarella y orégano.","p":259,"cmp":329,"img":"Pizza de pepperoni","show":true,"tags":["popular","contains_dairy"],"cal":1850,"sec":["Promociones","Lista con imagen"],"mods":["Término de la masa","Acompañamiento obligatorio","Quitar ingredientes (sin)"]},
   {"n":"Pizza individual 2x1","p":89,"cmp":178,"img":"Pizza Margarita","show":true,"tags":["vegetarian"],"sec":["Promociones","Mosaico vertical"]},
   {"n":"Agua mineral","d":"Sin existencias.","p":30,"img":"Limonada natural 1 L","show":true,"stock":0,"sec":["Agotados y límites"]},
   {"n":"Cerveza artesanal","d":"Agotada hasta mañana (sold_out_until).","p":55,"img":"Limonada natural 1 L","show":true,"sold_h":24,"sec":["Agotados y límites"]},
   {"n":"Brownie con helado","d":"Quedan pocas piezas.","p":68,"img":"Tiramisú","show":true,"stock":3,"tags":["contains_dairy","contains_nuts"],"sec":["Agotados y límites"]},
   {"n":"Refresco de lata (máx. 2)","d":"Tope de 2 por pedido.","p":22,"show":true,"max":2,"sec":["Agotados y límites"]},
   {"n":"Pizza de temporada (pausada)","d":"Pausada: no debe verse.","p":235,"img":"Pizza cuatro quesos","show":true,"av":false,"sec":["Lista con imagen"]},
   {"n":"Cotización de pizzas para evento","d":"Servicio con duración. Precio por confirmar.","p":0,"kind":"service","dur":60,"pt":"estimated","sec":["Servicios y precio estimado"]},
   {"n":"Taller de pizza para niños","d":"Servicio con precio fijo y duración de 90 minutos.","p":350,"kind":"service","dur":90,"img":"Pizza Margarita","show":true,"note":true,"sec":["Servicios y precio estimado"]},
   {"n":"Pizza por metro (precio estimado)","d":"Producto con precio estimado: se confirma al entregar.","p":650,"pt":"estimated","img":"Pizza de pepperoni","show":true,"sec":["Servicios y precio estimado"],"mods":["Quitar ingredientes (sin)"]},
   {"n":"Pizza lunes (solo en horario)","p":150,"show":true,"sec":["Solo los lunes por la mañana"]},
   {"n":"Producto en sección pausada","p":99,"show":true,"sec":["Sección pausada (no se ve)"]}
  ]$j$;

  -- Productos originales que se reutilizan en secciones nuevas / con grupos nuevos
  lnk := $j$[
   {"p":"Pizza de pepperoni","sec":["Mosaico horizontal"],"mods":["Quitar ingredientes (sin)","Término de la masa"]},
   {"p":"Pizza Margarita","sec":["Mosaico horizontal","Mosaico vertical"]},
   {"p":"Pizza cuatro quesos","sec":["Mosaico horizontal","Promociones"]},
   {"p":"Pizza hawaiana","sec":["Mosaico horizontal","Lista sin imagen"],"mods":["Quitar ingredientes (sin)"]},
   {"p":"Pizza mexicana","sec":["Mosaico horizontal"]},
   {"p":"Alitas (12 piezas)","sec":["Lista sin imagen"]},
   {"p":"Refresco 600 ml","sec":["Lista sin imagen"]}
  ]$j$;

  -- ===== Limpieza de una corrida anterior =====
  SELECT array_agg(x->>'n') INTO new_sections FROM jsonb_array_elements(sec) x;
  SELECT array_agg(x->>'n') INTO new_groups FROM jsonb_array_elements(grp) x;
  SELECT array_agg(x->>'n') INTO new_products FROM jsonb_array_elements(prd) x;
  DELETE FROM product_sections WHERE section_id IN (SELECT id FROM sections WHERE business_id=b AND name = ANY(new_sections));
  DELETE FROM sections WHERE business_id=b AND name = ANY(new_sections);
  DELETE FROM products WHERE business_id=b AND name = ANY(new_products);
  DELETE FROM product_modifiers WHERE modifier_group_id IN (SELECT id FROM modifier_groups WHERE business_id=b AND name = ANY(new_groups));
  DELETE FROM modifier_groups WHERE business_id=b AND name = ANY(new_groups);
  DELETE FROM modifier_options WHERE business_id=b AND id NOT IN (SELECT option_id FROM modifier_group_options)
    AND name IN ('Sin cebolla','Sin jitomate','Sin queso','Sin chile','Sin albahaca','Sin orégano','Delgada y crujiente','Gruesa y suave',
      'Mitad pepperoni','Mitad hawaiana','Mitad mexicana','Mitad margarita','Mitad cuatro quesos','Ranch','Chipotle','Cheddar','Cilantro limón','Sin aderezo',
      'Papas','Ensalada','Aros de cebolla','Opción oculta');

  -- ===== Secciones =====
  i := (SELECT COALESCE(max(position),0) FROM sections WHERE business_id=b);
  FOR o IN SELECT * FROM jsonb_array_elements(sec) LOOP
    i := i + 1;
    INSERT INTO sections(business_id,name,description,position,is_available,visualization_type,scroll_direction,schedule)
    VALUES (b,o->>'n',o->>'d',i,COALESCE((o->>'av')::boolean,true),(o->>'viz')::section_visualization_type,o->>'dir',o->'sched');
  END LOOP;

  -- ===== Grupos y opciones =====
  FOR o IN SELECT * FROM jsonb_array_elements(grp) LOOP
    INSERT INTO modifier_groups(business_id,name,min_selectable,max_selectable,is_available)
    VALUES (b,o->>'n',(o->>'min')::int,(o->>'max')::int,COALESCE((o->>'av')::boolean,true)) RETURNING id INTO gid;
    i := 0;
    FOR n IN SELECT jsonb_array_elements(o->'opts')::text LOOP
      i := i + 1;
      INSERT INTO modifier_options(business_id,name,extra_price,is_available)
      VALUES (b,(n::jsonb)->>0,((n::jsonb)->>1)::numeric,COALESCE(((n::jsonb)->>2)::boolean,true)) RETURNING id INTO oid;
      INSERT INTO modifier_group_options(group_id,option_id,position) VALUES (gid,oid,i);
    END LOOP;
  END LOOP;

  -- ===== Productos nuevos =====
  FOR o IN SELECT * FROM jsonb_array_elements(prd) LOOP
    INSERT INTO products(business_id,name,description,price,compare_at_price,image_url,show_image,allow_note,tags,calories,
                         kind,price_type,duration_minutes,stock,sold_out_until,max_per_order,is_available)
    VALUES (b,o->>'n',o->>'d',(o->>'p')::numeric,(o->>'cmp')::numeric,
            (SELECT image_url FROM products WHERE business_id=b AND name=o->>'img' AND image_url<>'' LIMIT 1),
            COALESCE((o->>'show')::boolean,true),COALESCE((o->>'note')::boolean,false),
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(o->'tags')),'{}'::text[]),(o->>'cal')::int,
            COALESCE(o->>'kind','product'),COALESCE(o->>'pt','fixed'),(o->>'dur')::int,(o->>'stock')::int,
            CASE WHEN o ? 'sold_h' THEN now() + ((o->>'sold_h')::int || ' hours')::interval END,
            (o->>'max')::int,COALESCE((o->>'av')::boolean,true))
    RETURNING id INTO pid;
    FOR n IN SELECT jsonb_array_elements_text(o->'sec') LOOP
      INSERT INTO product_sections(product_id,section_id)
      SELECT pid,id FROM sections WHERE business_id=b AND name=n;
    END LOOP;
    i := 0;
    FOR n IN SELECT jsonb_array_elements_text(o->'mods') LOOP
      i := i + 1;
      INSERT INTO product_modifiers(product_id,modifier_group_id,position)
      SELECT pid,id,i FROM modifier_groups WHERE business_id=b AND name=n;
    END LOOP;
  END LOOP;

  -- ===== Productos originales: secciones y grupos nuevos =====
  FOR o IN SELECT * FROM jsonb_array_elements(lnk) LOOP
    SELECT id INTO pid FROM products WHERE business_id=b AND name=o->>'p';
    FOR n IN SELECT jsonb_array_elements_text(o->'sec') LOOP
      INSERT INTO product_sections(product_id,section_id)
      SELECT pid,id FROM sections WHERE business_id=b AND name=n
      ON CONFLICT DO NOTHING;
    END LOOP;
    i := (SELECT COALESCE(max(position),0) FROM product_modifiers WHERE product_id=pid);
    FOR n IN SELECT jsonb_array_elements_text(o->'mods') LOOP
      i := i + 1;
      INSERT INTO product_modifiers(product_id,modifier_group_id,position)
      SELECT pid,id,i FROM modifier_groups WHERE business_id=b AND name=n
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END
$seed$;
