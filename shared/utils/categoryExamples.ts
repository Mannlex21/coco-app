// Ejemplos de los campos según el giro. Solo son textos de ayuda (placeholder): no cambian lo que se guarda.

export interface Examples {
	business: string;
	about: string;
	product: string;
	description: string;
	section: string;
	/** Descripción de una sección. */
	sectionNote: string;
	/** Nota que un cliente deja en un producto. */
	note: string;
	/** Qué archivo pedirle al cliente. */
	attachment: string;
	/** Qué etiquetas tienen sentido. */
	tags: string;
	/** Título de un anuncio. */
	ad: string;
	group: string;
	option: string;
	variant: string;
}

// En este orden: negocio, reseña, producto o servicio, descripción, secciones, grupo de extras, extra, variantes.
type Row = [string, string, string, string, string, string, string, string];

const CATEGORIES: Record<string, Row> = {
	food: ["Fonda Doña Mary", "Comida casera y antojitos", "Enchiladas rojas", "Ingredientes, porciones y con qué se sirve", "Desayunos, Comidas, Bebidas", "Elige tu guisado", "Huevo extra", "Media orden, Orden"],
	fast_food: ["Burgers Don Pepe", "Hamburguesas, hot dogs y papas", "Hamburguesa doble queso", "Ingredientes y tamaño de la carne", "Hamburguesas, Combos, Bebidas", "Agrega extras", "Tocino", "Sencilla, Doble"],
	cafe: ["Café La Esquina", "Café, frappés y postres", "Capuchino", "Tipo de café, leche y tamaño", "Calientes, Fríos, Postres", "Elige tu leche", "Leche de almendra", "Chico, Grande"],
	bakery: ["Pastelería Lupita", "Pan del día y pasteles por encargo", "Pastel de chocolate", "Tamaño, sabor y para cuántas personas", "Pasteles, Pan dulce, Gelatinas", "Elige el relleno", "Cajeta", "10 personas, 20 personas"],
	icecream: ["Paletería La Michoacana", "Helados, paletas y aguas frescas", "Nieve de limón", "Sabor y tamaño", "Helados, Paletas, Aguas", "Agrega toppings", "Chispas de chocolate", "1 bola, 2 bolas"],
	snacks: ["Botanas El Güero", "Elotes, papas y dorilocos", "Tostitos preparados", "Qué lleva y qué tanto pica", "Elotes, Papas, Bebidas", "¿Con qué los preparamos?", "Queso amarillo", "Chico, Grande"],
	tortilla: ["Tortillería San Juan", "Tortillas de maíz y harina, masa", "Tortillas de maíz", "Se venden por kilo o por paquete", "Tortillas, Masa, Salsas", "Agrega", "Salsa de la casa", "½ kg, 1 kg"],
	butcher: ["Carnicería El Toro", "Cortes de res y cerdo", "Bistec de res", "Corte, grosor y cómo se entrega", "Res, Cerdo, Embutidos", "¿Cómo lo cortamos?", "En cubos", "½ kg, 1 kg"],
	poultry: ["Pollería La Granja", "Pollo fresco y preparado", "Pechuga sin hueso", "Pieza y cómo se corta", "Piezas, Pollo entero, Preparados", "¿Cómo lo cortamos?", "En milanesas", "½ kg, 1 kg"],
	seafood: ["Pescadería El Puerto", "Pescado y mariscos frescos", "Filete de tilapia", "Si va limpio, con cabeza o en filete", "Pescados, Camarón, Preparados", "¿Cómo lo limpiamos?", "Sin espinas", "½ kg, 1 kg"],
	produce: ["Frutería La Huerta", "Fruta y verdura del día", "Jitomate saladet", "Madurez y origen", "Frutas, Verduras, Chiles", "¿Cómo lo quieres?", "Maduro", "½ kg, 1 kg"],
	dairy: ["Cremería Los Altos", "Quesos, cremas y carnes frías", "Queso panela", "Marca y cómo se entrega", "Quesos, Cremas, Carnes frías", "¿Cómo lo cortamos?", "En rebanadas", "¼ kg, ½ kg"],
	water: ["Purificadora El Manantial", "Garrafones a domicilio", "Garrafón de 20 litros", "Si es rellenado o con envase nuevo", "Garrafones, Botellas, Hielo", "¿Traes envase?", "Envase nuevo", "10 L, 20 L"],
	candy: ["Dulcería La Piñata", "Dulces y botanas para fiestas", "Bolsa de dulces surtidos", "Contenido y peso de la bolsa", "Dulces, Chocolates, Piñatas", "Arma tu bolsa", "Paletas", "½ kg, 1 kg"],
	grocery: ["Abarrotes Don Chuy", "Despensa y lo del diario", "Arroz 1 kg", "Marca y presentación", "Despensa, Bebidas, Limpieza", "Elige la marca", "Bolsa", "900 g, 1 kg"],
	pharmacy: ["Farmacia San José", "Medicamentos sin receta y cuidado personal", "Paracetamol 500 mg", "Presentación y número de piezas", "Medicamentos, Bebés, Cuidado personal", "Elige la presentación", "Tabletas", "10 tabletas, 20 tabletas"],
	clothing: ["Moda Karen", "Ropa y calzado para toda la familia", "Playera de algodón", "Material, medidas y marca", "Playeras, Pantalones, Calzado", "Elige el color", "Negro", "Chica, Mediana, Grande"],
	stationery: ["Papelería El Lápiz", "Útiles, copias e impresiones", "Impresión a color", "Tamaño y tipo de papel", "Impresiones, Útiles, Regalos", "Acabado", "Engargolado", "Carta, Oficio"],
	gifts: ["Regalos Sorpresa", "Detalles y arreglos para toda ocasión", "Caja de regalo", "Qué incluye y para qué ocasión", "Cumpleaños, Amor, Bebés", "Personaliza tu regalo", "Tarjeta con mensaje", "Chica, Grande"],
	jewelry: ["Joyería Brillo", "Joyería y bisutería", "Aretes de plata", "Material y medidas", "Aretes, Collares, Pulseras", "Estuche", "Estuche de regalo", "Plata, Chapa de oro"],
	fabrics: ["Mercería La Aguja", "Telas, hilos y listones", "Tela de algodón", "Ancho, material y color", "Telas, Hilos, Listones", "Elige el color", "Azul marino", "1.5 m de ancho"],
	retail: ["Tienda La Sorpresa", "Ropa, regalos y accesorios", "Mochila escolar", "Material, medidas y marca", "Novedades, Accesorios, Ofertas", "Elige el color", "Rojo", "Chica, Grande"],
	hardware: ["Ferretería El Martillo", "Herramientas y materiales", "Cemento gris", "Marca, medida y uso", "Herramientas, Plomería, Electricidad", "Elige la medida", "1/2 pulgada", "25 kg, 50 kg"],
	paint: ["Pinturas Color Vivo", "Pinturas y accesorios", "Pintura vinílica blanca", "Rendimiento y acabado", "Vinílicas, Esmaltes, Accesorios", "Igualamos tu color", "Color preparado", "1 L, 4 L, 19 L"],
	furniture: ["Mueblería El Roble", "Muebles para tu casa", "Comedor de 4 sillas", "Material, medidas y color", "Salas, Comedores, Recámaras", "Elige el color", "Nogal", "Individual, Matrimonial"],
	appliances: ["Electrohogar Ruiz", "Electrodomésticos nuevos", "Licuadora 10 velocidades", "Marca, capacidad y garantía", "Cocina, Lavado, Clima", "Garantía", "Garantía extendida", "Blanco, Negro"],
	home_improvement: ["Casa Bonita", "Acabados y mejoras para el hogar", "Cortina para sala", "Material, medidas y color", "Cortinas, Pisos, Iluminación", "Elige la medida", "Instalación", "1.5 m, 2 m"],
	pets: ["Mascotas Firulais", "Alimento y accesorios", "Croquetas para adulto", "Marca, edad y peso del costal", "Perros, Gatos, Accesorios", "Elige el sabor", "Pollo", "2 kg, 10 kg"],
	florist: ["Florería Las Rosas", "Ramos y arreglos florales", "Ramo de 12 rosas", "Flores, colores y tamaño", "Ramos, Arreglos, Ocasiones", "Agrega un detalle", "Globo y tarjeta", "12 rosas, 24 rosas"],
	auto_parts: ["Refaccionaria El Pistón", "Refacciones y aceites", "Balatas delanteras", "Marca, modelo y año compatibles", "Motor, Frenos, Aceites", "¿Para qué auto?", "Con instalación", "Delanteras, Traseras"],
	electronics: ["Celulares Conecta", "Celulares y accesorios", "Cargador tipo C", "Marca, modelos compatibles y garantía", "Celulares, Fundas, Cargadores", "Elige el color", "Mica instalada", "64 GB, 128 GB"],
	toys: ["Juguetería Arcoíris", "Juguetes para todas las edades", "Carro a control remoto", "Edad recomendada y si usa pilas", "Bebés, Niños, Juegos de mesa", "Envoltura", "Envoltura de regalo", "Rojo, Azul"],
	beauty: ["Barbería El Corte", "Cortes, color y uñas", "Corte de cabello", "Qué incluye y cómo llegar preparado", "Cortes, Color, Uñas", "Agrega al servicio", "Arreglo de barba", "Cabello corto, Cabello largo"],
	health: ["Consultorio Vida Sana", "Consultas y terapias con cita", "Consulta general", "Qué incluye y qué debe traer el paciente", "Consultas, Terapias, Estudios", "Agrega al servicio", "Toma de presión", "Primera vez, Seguimiento"],
	repairs: ["Servicios Don Beto", "Plomería, electricidad y reparaciones", "Reparación de fuga", "Qué incluye la visita y qué se cobra aparte", "Plomería, Electricidad, Pintura", "Agrega al servicio", "Material incluido", "Chica, Grande"],
	auto: ["Autolavado Brillante", "Lavado y mecánica ligera", "Lavado y aspirado", "Qué incluye según el tamaño del auto", "Lavado, Afinación, Frenos", "Agrega al servicio", "Encerado", "Auto, Camioneta"],
	professional: ["Despacho Ruiz", "Asesoría contable y legal", "Asesoría fiscal", "Qué se revisa y qué documentos traer", "Contable, Legal, Trámites", "Agrega al servicio", "Entrega de reporte", "En persona, En línea"],
	education: ["Academia Avanza", "Clases particulares y talleres", "Clase de inglés", "Nivel, duración y material", "Idiomas, Regularización, Talleres", "Agrega a la clase", "Material impreso", "Individual, Grupal"],
	services: ["Servicios La Central", "Servicios con cita", "Sesión de fotos", "Qué incluye y cómo prepararse", "Básicos, Completos, Eventos", "Agrega al servicio", "Entrega el mismo día", "1 hora, 2 horas"],
	laundry: ["Lavandería Burbujas", "Lavado, planchado y tintorería", "Lavado por carga", "Cuántos kilos y en cuánto se entrega", "Lavado, Planchado, Tintorería", "Agrega al servicio", "Suavizante", "5 kg, 10 kg"],
};

const OTHER: Row = ["El nombre de tu negocio", "Qué vendes o qué haces", "Nombre del producto", "Qué es, qué incluye y medidas", "Lo más pedido, Novedades", "Agrega extras", "Extra", "Chico, Grande"];

const SECTION_NOTES: Record<string, string> = {
	food: "Incluyen arroz, frijoles y tortillas.",
	fast_food: "Todos los combos incluyen papas y refresco.",
	cafe: "Con leche entera o deslactosada.",
	bakery: "Pídelos con un día de anticipación.",
	icecream: "Sabores de temporada hechos en casa.",
	snacks: "Preparados al momento, con chile al gusto.",
	tortilla: "Hechas el mismo día.",
	butcher: "Cortamos al grosor que pidas.",
	poultry: "Pollo fresco del día.",
	seafood: "Lo que llegó hoy, limpio y sin espinas.",
	produce: "Escogida por la mañana.",
	dairy: "Rebanado o en trozo, como lo prefieras.",
	water: "Entrega y recogida de envase.",
	candy: "Ideal para piñatas y mesas de dulces.",
	grocery: "Lo básico para tu despensa.",
	pharmacy: "Productos de venta libre.",
	clothing: "Revisa la guía de tallas en cada prenda.",
	stationery: "Envía tu archivo y lo tenemos listo.",
	gifts: "Incluyen envoltura y tarjeta.",
	jewelry: "Piezas con estuche incluido.",
	fabrics: "Se cortan a la medida.",
	retail: "Novedades de la semana.",
	hardware: "Dinos la medida y te asesoramos.",
	paint: "Igualamos el color que necesites.",
	furniture: "Pregunta por medidas y acabados.",
	appliances: "Nuevos y con garantía.",
	home_improvement: "Pregunta por la instalación.",
	pets: "Para cachorros, adultos y mayores.",
	florist: "Flores frescas, armadas el mismo día.",
	auto_parts: "Confirma marca, modelo y año de tu auto.",
	electronics: "Con garantía y factura.",
	toys: "Para distintas edades.",
	beauty: "Incluye lavado y peinado.",
	health: "Con cita previa; llega 10 minutos antes.",
	repairs: "La visita incluye revisión y presupuesto.",
	auto: "El precio cambia según el tamaño del auto.",
	professional: "Primera asesoría sin compromiso.",
	education: "Incluye material de la clase.",
	services: "Con cita y confirmación el mismo día.",
	laundry: "Entrega en 24 horas.",
};

const NOTES: Record<string, string> = { food: "sin cebolla", fast_food: "sin cebolla", snacks: "sin chile", cafe: "sin azúcar", icecream: "sin chispas", bakery: "con el nombre Ana", butcher: "cortes delgados", poultry: "sin piel", seafood: "sin cabeza", produce: "que estén maduros", florist: "con tarjeta para mamá", gifts: "con tarjeta para mamá" };

const ATTACHMENTS: Record<string, string> = { stationery: "Archivo a imprimir", pharmacy: "Receta médica", bakery: "Foto del pastel que quieres", gifts: "Foto o diseño a personalizar", florist: "Foto del arreglo que quieres" };

const FOOD_CATEGORIES = ["food", "fast_food", "cafe", "bakery", "icecream", "snacks", "tortilla"];

const SERVICE_CATEGORIES = ["beauty", "health", "repairs", "auto", "professional", "education", "laundry", "services"];
const OTHER_SERVICE: Row = ["El nombre de tu negocio", "Qué haces", "Nombre del servicio", "Qué incluye y cómo prepararse", "Básicos, Completos", "Agrega al servicio", "Extra", "Básico, Completo"];

/** `kind`: en un giro de productos un servicio (o al revés) usa textos genéricos. */
export const examplesFor = (category: string | undefined, kind?: "product" | "service"): Examples => {
	const isService = SERVICE_CATEGORIES.includes(category ?? "");
	const matches = !kind || (kind === "service") === isService;
	const row = matches ? (CATEGORIES[category ?? ""] ?? OTHER) : kind === "service" ? OTHER_SERVICE : OTHER;
	const [business, about, product, description, section, group, option, variant] = row;
	const key = matches ? (category ?? "") : "";
	const sectionNote = SECTION_NOTES[key] ?? (kind === "service" || (!kind && isService) ? "Lo que incluyen estos servicios." : "Lo que comparten estos productos.");
	const note = NOTES[key] ?? "algún detalle";
	const attachment = ATTACHMENTS[key] ?? "Foto de referencia";
	const tags = FOOD_CATEGORIES.includes(key) ? "Picante, vegano…" : "Nuevo, más vendido…";
	const ad = CATEGORIES[key] ? `10% en ${product.toLowerCase()} los martes` : "10% de descuento los martes";
	return { business, about, product, description, section, sectionNote, note, attachment, tags, ad, group, option, variant };
};
