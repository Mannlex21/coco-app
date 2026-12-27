export type LegalDocKind = "terms" | "privacy";

interface LegalDoc {
	title: string;
	updated: string;
	sections: { heading: string; body: string }[];
}

// Las mismas dos secciones de los términos de la web (coco-web, src/content/legal.ts).
const CONTENT_RULES = [
	{
		heading: "7. Productos y contenido prohibidos",
		body:
			"No se puede publicar, vender ni pedir por Coco, incluidos los mandados:\n" +
			"• Drogas ilegales y productos derivados de ellas.\n" +
			"• Medicamentos que requieren receta médica y sustancias controladas.\n" +
			"• Armas, municiones, explosivos y pirotecnia.\n" +
			"• Contenido o productos sexuales para adultos.\n" +
			"• Cigarrillos electrónicos y vapeadores.\n" +
			"• Mercancía robada, falsificada o que no tengas derecho a vender, y animales silvestres.\n" +
			"• Cualquier otro producto o servicio prohibido por la ley en México.\n" +
			"Las bebidas alcohólicas solo las puede publicar un negocio autorizado por Coco, con sus permisos vigentes, y solo se entregan a mayores de edad.\n" +
			"Las fotos, nombres y descripciones deben corresponder a lo que se vende y no pueden incluir desnudos, violencia, odio ni datos de otras personas.",
	},
	{
		heading: "8. Reportes, advertencias y suspensión",
		body:
			"Los productos se publican sin revisión previa: el negocio responde por lo que publica. Cualquier cliente puede reportar un producto o un negocio desde la app.\n" +
			"Coco puede, al revisar un reporte o por su cuenta, ocultar o eliminar productos, secciones, extras, fotos o textos, y avisará al negocio con el motivo. Algunas palabras no se pueden usar en el catálogo.\n" +
			"Según la gravedad y la repetición, Coco puede enviar una advertencia, suspender el negocio o la cuenta, o darlos de baja. Una falta grave (por ejemplo, drogas, armas o contenido sexual con menores) causa la baja inmediata, sin advertencia previa, y puede denunciarse a las autoridades.\n" +
			"Si crees que una medida fue un error, escribe a support@mannlex21.dev.",
	},
];

export const LEGAL_DOCS: Record<LegalDocKind, LegalDoc> = {
	terms: {
		title: "Términos y Condiciones",
		updated: "27 de diciembre de 2026",
		sections: [
			{
				heading: "1. Qué es Coco",
				body: "Coco es una plataforma que conecta negocios locales con clientes y repartidores de tu localidad. Coco no prepara ni entrega los pedidos: cada negocio es responsable de sus productos y cada repartidor de su entrega.",
			},
			{
				heading: "2. Tu cuenta",
				body: "Debes dar información verdadera y mantenerla actualizada. Eres responsable de la actividad de tu cuenta y de cuidar tu contraseña. Puedes eliminar tu cuenta cuando quieras desde Perfil → Mi Perfil.",
			},
			{
				heading: "3. Negocios",
				body: "El negocio es responsable de la exactitud de su catálogo, precios, horarios, tiempos de preparación y disponibilidad, de la calidad y legalidad de lo que vende, de las garantías que ofrezca y de cumplir los pedidos que acepta. Debe contar con los permisos que exija su giro; las farmacias, con su aviso de funcionamiento ante COFEPRIS. Está prohibido ofrecer o pedir en Coco, incluso por mandado, bebidas alcohólicas, medicamentos que requieran receta o controlados, tabaco, cannabis y cualquier sustancia ilegal. Coco puede suspender negocios que incumplan estas reglas o reciban reportes graves.",
			},
			{
				heading: "4. Pedidos y repartidores",
				body: "El negocio decide si acepta un pedido y quién lo entrega: un repartidor propio o uno independiente. Los repartidores propios se vinculan con un código; los independientes pueden aceptar ofertas de pedidos y son responsables de su entrega.",
			},
			{
				heading: "5. Comisiones y pagos",
				body: "Coco cobra una comisión por pedidos y citas, y algunas cancelaciones. Los montos vigentes y los pedidos sin comisión de cada mes se muestran en la app y en coco.mannlex21.dev. Lo que debes se liquida en la fecha de corte indicada en la app. Si cobras con tarjeta, la comisión del procesador de pagos se descuenta de tu venta. Un pedido a domicilio aceptado que no salga en 24 horas se cancela solo; si no le asignaste repartidor ni intentaste ofrecerlo a uno independiente, cuenta como cancelación tuya. Si un cliente desconoce un pago con tarjeta y liberaste el PIN de ese pedido, o entregaste con tu propio repartidor, el monto puede descontarse de tu cuenta. Mientras exista un adeudo pendiente no podrás eliminar tu cuenta.",
			},
			{
				heading: "6. Conducta",
				body: "No puedes usar Coco para actividades ilegales, publicar contenido engañoso u ofensivo, ni intentar vulnerar la plataforma. No toleramos contenido ofensivo ni usuarios abusivos: puedes reportar una reseña o bloquear a su autor, y revisamos los reportes en menos de 24 horas. Podemos quitar contenido y limitar o suspender cuentas.",
			},
			...CONTENT_RULES,
			{
				heading: "9. Cambios y contacto",
				body: "Podemos actualizar estos términos; los cambios importantes se avisarán en la app. Seguir usando Coco después de un cambio implica aceptarlo.",
			},
		],
	},
	privacy: {
		title: "Política de Privacidad",
		updated: "23 de diciembre de 2026",
		sections: [
			{
				heading: "1. Qué datos recopilamos",
				body: "Tu nombre, teléfono, correo y foto; los datos de tu negocio (nombre, dirección, horarios, catálogo, imágenes); los pedidos que recibes y su historial; y un identificador de tu dispositivo para enviarte notificaciones.",
			},
			{
				heading: "2. Para qué los usamos",
				body: "Para operar la plataforma: mostrar tu negocio a los clientes, recibir y asignar pedidos, notificarte de lo que ocurre, calcular comisiones y dar soporte. No vendemos tus datos.",
			},
			{
				heading: "3. Con quién los compartimos",
				body: "Los clientes ven la información pública de tu negocio. Los repartidores que entregan un pedido ven los datos necesarios de ese pedido. Usamos proveedores de infraestructura (base de datos, almacenamiento y envío de notificaciones) que procesan datos únicamente para prestar el servicio.",
			},
			{
				heading: "4. Notificaciones",
				body: "Puedes elegir qué avisos recibir en Perfil → Preferencias → Notificaciones, o desactivarlos desde los ajustes de tu teléfono.",
			},
			{
				heading: "5. Tus derechos",
				body: "Puedes consultar y corregir tus datos desde la app, y eliminar tu cuenta desde Perfil → Mi Perfil. Al eliminarla borramos tu perfil, tus negocios, catálogo y pedidos asociados, salvo lo que la ley nos obligue a conservar.",
			},
			{
				heading: "6. Seguridad y conservación",
				body: "Protegemos tus datos con acceso restringido por cuenta y conexiones cifradas. Los archivos que adjuntes a un pedido solo los ven tú y ese negocio, y se borran 7 días después de que el pedido se cierra. Los conservamos mientras tengas una cuenta activa.",
			},
			{
				heading: "7. Cambios",
				body: "Si cambiamos esta política te lo avisaremos en la app.",
			},
		],
	},
};

// Privacidad de la app de cliente (LEGAL_DOCS habla al negocio). Por revisar con un abogado.
export const CLIENT_PRIVACY: LegalDoc = {
	title: "Política de Privacidad",
	updated: "26 de diciembre de 2026",
	sections: [
		{
			heading: "1. Qué datos recopilamos",
			body: "Tu nombre, correo, teléfono y foto de perfil; si entras con Google o Apple, el nombre y correo que nos dé esa cuenta. Tus direcciones de entrega y su punto en el mapa; tus pedidos, citas y mandados con sus notas; tus negocios favoritos, reseñas y reportes; y un identificador de tu dispositivo para enviarte notificaciones. Las fotos y archivos que subas, como comprobantes de pago, fotos de un mandado o flete y lo que un negocio te pida para un pedido, incluida una receta médica, que puede contener datos de salud. Si tocas «Reportar un problema», el mensaje lleva la versión de la app, tu sistema y el último error, y lo ves completo antes de enviarlo.",
		},
		{
			heading: "2. Ubicación",
			body: "La ubicación de tu teléfono solo se usa cuando la pides para llenar una dirección, con la app abierta. No te seguimos en segundo plano. Durante un pedido a domicilio puedes ver por dónde va el repartidor.",
		},
		{
			heading: "3. Pagos con tarjeta",
			body: "El número y el código de seguridad de tu tarjeta van directo a Mercado Pago; Coco no los guarda. Las tarjetas que guardes quedan en Mercado Pago, ligadas a tu correo, y en la app solo ves datos parciales como sus últimos cuatro dígitos.",
		},
		{
			heading: "4. Para qué los usamos",
			body: "Para crear y proteger tu cuenta, tomar y entregar tus pedidos, calcular el envío, cobrar, avisarte de lo que ocurre y dar soporte. No vendemos tus datos ni los usamos para publicidad.",
		},
		{
			heading: "5. Con quién los compartimos",
			body: "El negocio y el repartidor de un pedido ven tu nombre, teléfono y dirección de entrega de ese pedido. Usamos proveedores que procesan datos solo para dar el servicio: Supabase (base de datos, cuentas y archivos), Mapbox y OSRM (mapas, direcciones y rutas), Mercado Pago (tarjetas), Google y Apple (inicio de sesión y notificaciones), Expo (envío de notificaciones) y nuestro proveedor de correo. WhatsApp solo se abre cuando tú tocas un botón para escribir.",
		},
		{
			heading: "6. Notificaciones",
			body: "Puedes elegir qué avisos recibir en Perfil → Preferencias → Notificaciones, o desactivarlos desde los ajustes de tu teléfono.",
		},
		{
			heading: "7. Tus derechos y eliminación de cuenta",
			body: "Puedes consultar y corregir tus datos desde la app, y eliminar tu cuenta desde Perfil → Mi Perfil cuando no tengas pedidos en curso. Se borran tus direcciones, tus tarjetas guardadas y el identificador de tu dispositivo, y quitamos tu nombre, correo, teléfono y foto de tu perfil. Si ya hiciste pedidos, se conservan como registro de la venta, sin tu nombre, teléfono ni dirección.",
		},
		{
			heading: "8. Seguridad y conservación",
			body: "Protegemos tus datos con acceso restringido por cuenta y conexiones cifradas. Los archivos que adjuntes a un pedido son privados y se borran 7 días después de que el pedido se entrega o se cancela. El recorrido del repartidor se borra a los 30 días y los avisos de tu bandeja a los 60. Lo demás se conserva mientras tu cuenta esté activa y el tiempo que exija la ley.",
		},
		{
			heading: "9. Menores, cambios y contacto",
			body: "Coco no está dirigida a menores de 18 años. Si cambiamos esta política te lo avisaremos en la app. Dudas sobre tus datos: support@mannlex21.dev.",
		},
	],
};

// Textos base para repartidores (por revisar con un abogado antes de publicar).
export const DRIVER_LEGAL_DOCS: Record<LegalDocKind, LegalDoc> = {
	terms: {
		title: "Términos y Condiciones",
		updated: "27 de diciembre de 2026",
		sections: [
			{
				heading: "1. Qué es Coco",
				body: "Coco es una plataforma que conecta negocios locales con clientes y repartidores de tu localidad. Coco no prepara ni entrega los pedidos: cada negocio es responsable de sus productos y cada repartidor de su entrega.",
			},
			{
				heading: "2. Tu cuenta",
				body: "Debes dar información verdadera y mantenerla actualizada. Eres responsable de la actividad de tu cuenta y de cuidar tu contraseña. Puedes eliminar tu cuenta cuando quieras desde Perfil → Mi Perfil, siempre que no tengas entregas en curso.",
			},
			{
				heading: "3. Repartidores",
				body: "Puedes ser repartidor propio de uno o varios negocios, que te vinculan con tu código y a quienes debes aceptar, o repartidor independiente que toma ofertas de pedidos. Eres responsable de entregar con cuidado los pedidos que aceptas, de cumplir las leyes de tránsito y de tu propio equipo de trabajo.",
			},
			{
				heading: "4. Pedidos y cobro",
				body: "Al entregar un pedido cobras en efectivo al cliente el total indicado. Tu pago como repartidor propio es un acuerdo privado con el negocio, fuera de la app; como independiente, la tarifa de envío del pedido se muestra antes de aceptarlo. Solo puedes llevar un pedido a la vez.",
			},
			{
				heading: "5. Comisiones",
				body: "Como independiente, la tarifa de envío de cada entrega se muestra antes de aceptarla. Las condiciones de comisión sobre entregas están en revisión; cualquier cobro se avisará antes de aplicarse. Por mandados y fletes Coco sí cobra comisión; los montos vigentes y los gratis de cada mes se muestran en la app y en coco.mannlex21.dev. Si cobras con tarjeta, la comisión del procesador de pagos se descuenta de tu tarifa. Si el negocio libera el PIN y no hay registro de tu ubicación que muestre que llegaste, el monto de un pago desconocido puede descontarse de tu cuenta tras revisión. Mientras exista un adeudo pendiente no podrás eliminar tu cuenta.",
			},
			{
				heading: "6. Conducta",
				body: "No puedes usar Coco para actividades ilegales, engañar a clientes o negocios, ni intentar vulnerar la plataforma. No toleramos contenido ofensivo ni usuarios abusivos: puedes reportar una reseña o bloquear a su autor, y revisamos los reportes en menos de 24 horas. Podemos quitar contenido y limitar o suspender cuentas.",
			},
			...CONTENT_RULES,
			{
				heading: "9. Cambios y contacto",
				body: "Podemos actualizar estos términos; los cambios importantes se avisarán en la app. Seguir usando Coco después de un cambio implica aceptarlo.",
			},
		],
	},
	privacy: {
		title: "Política de Privacidad",
		updated: "6 de diciembre de 2026",
		sections: [
			{
				heading: "1. Qué datos recopilamos",
				body: "Tu nombre, teléfono, correo y foto; tu disponibilidad (En línea), los negocios con los que estás vinculado, los pedidos que entregas y su historial; tu ubicación mientras llevas un pedido a domicilio (también con la app en segundo plano) y el punto donde confirmas la entrega, como prueba de entrega; y un identificador de tu dispositivo para enviarte notificaciones.",
			},
			{
				heading: "2. Para qué los usamos",
				body: "Para operar la plataforma: ofrecerte y asignarte pedidos, notificarte de lo que ocurre, calcular comisiones y dar soporte. No vendemos tus datos.",
			},
			{
				heading: "3. Con quién los compartimos",
				body: "Los negocios con los que trabajas ven tu nombre y teléfono; el negocio y el cliente de un pedido que llevas ven que tú lo entregas. Tú ves los datos del cliente solo de los pedidos que tienes asignados. Usamos proveedores de infraestructura (base de datos, almacenamiento y envío de notificaciones) que procesan datos únicamente para prestar el servicio.",
			},
			{
				heading: "4. Notificaciones",
				body: "Puedes elegir qué avisos recibir en Perfil → Preferencias → Notificaciones, o desactivarlos desde los ajustes de tu teléfono.",
			},
			{
				heading: "5. Tus derechos",
				body: "Puedes consultar y corregir tus datos desde la app, y eliminar tu cuenta desde Perfil → Mi Perfil. Al eliminarla, si tienes historial de entregas, se anonimiza tu perfil y se conservan los pedidos sin tus datos de contacto; el resto se borra, salvo lo que la ley nos obligue a conservar.",
			},
			{
				heading: "6. Seguridad y conservación",
				body: "Protegemos tus datos con acceso restringido por cuenta y conexiones cifradas. Los conservamos mientras tengas una cuenta activa.",
			},
			{
				heading: "7. Cambios",
				body: "Si cambiamos esta política te lo avisaremos en la app.",
			},
		],
	},
};
