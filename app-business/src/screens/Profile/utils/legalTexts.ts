export type LegalDocKind = "terms" | "privacy";

interface LegalDoc {
	title: string;
	updated: string;
	sections: { heading: string; body: string }[];
}

export const LEGAL_DOCS: Record<LegalDocKind, LegalDoc> = {
	terms: {
		title: "Términos y Condiciones",
		updated: "6 de diciembre de 2026",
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
				body: "El negocio es responsable de la exactitud de su catálogo, precios, horarios, tiempos de preparación y disponibilidad, de la calidad y legalidad de lo que vende y de cumplir los pedidos que acepta. Coco puede suspender negocios que incumplan estas reglas o reciban reportes graves.",
			},
			{
				heading: "4. Pedidos y repartidores",
				body: "El negocio decide si acepta un pedido y quién lo entrega: un repartidor propio o uno independiente. Los repartidores propios se vinculan con un código; los independientes pueden aceptar ofertas de pedidos y son responsables de su entrega.",
			},
			{
				heading: "5. Comisiones y pagos",
				body: "Coco puede cobrar una comisión por pedido, que se acumula en tu adeudo semanal y se liquida en la fecha de corte indicada en la app. Mientras exista un adeudo pendiente no podrás eliminar tu cuenta.",
			},
			{
				heading: "6. Conducta",
				body: "No puedes usar Coco para actividades ilegales, publicar contenido engañoso u ofensivo, ni intentar vulnerar la plataforma. Podemos limitar o suspender cuentas que lo hagan.",
			},
			{
				heading: "7. Cambios y contacto",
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
				body: "Protegemos tus datos con acceso restringido por cuenta y conexiones cifradas. Los conservamos mientras tengas una cuenta activa.",
			},
			{
				heading: "7. Cambios",
				body: "Si cambiamos esta política te lo avisaremos en la app.",
			},
		],
	},
};
