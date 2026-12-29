import type { BusinessStatus, UserRole, UserStatus } from "@/api/admin";

export type Tone = "success" | "warning" | "error" | "info" | "neutral";

export const BUSINESS_STATUS: Record<BusinessStatus, { label: string; tone: Tone }> = {
	pending_approval: { label: "Por aprobar", tone: "warning" },
	active: { label: "Activo", tone: "success" },
	suspended: { label: "Suspendido", tone: "error" },
	inactive: { label: "Inactivo", tone: "neutral" },
};

export const USER_ROLE: Record<UserRole, string> = {
	client: "Cliente",
	business: "Negocio",
	driver: "Repartidor",
	admin: "Administrador",
};

export const USER_STATUS: Record<UserStatus | "partial", { label: string; tone: Tone }> = {
	active: { label: "Activo", tone: "success" },
	suspended: { label: "Suspendido", tone: "error" },
	partial: { label: "Suspensión parcial", tone: "warning" },
};

export const ORDER_STATUS: Record<string, { label: string; tone: Tone }> = {
	pending: { label: "Pendiente", tone: "warning" },
	accepted: { label: "Aceptado", tone: "info" },
	ready: { label: "Listo para recoger", tone: "success" },
	assigned: { label: "Asignado", tone: "info" },
	in_transit: { label: "En camino", tone: "info" },
	delivered: { label: "Entregado", tone: "success" },
	cancelled: { label: "Cancelado", tone: "error" },
};

export const FULFILLMENT: Record<string, string> = {
	delivery: "Envío",
	pickup: "Recoger",
	service: "Cita",
};

export const FULFILLMENT_MODES = [
	{ value: "delivery", label: "Envío" },
	{ value: "pickup", label: "Recoger" },
	{ value: "service", label: "Cita" },
];

export const SERVICE_PLACES = [
	{ value: "at_business", label: "En el negocio" },
	{ value: "at_client", label: "A domicilio" },
];

/** Agrupa las claves de platform_settings por prefijo para mostrarlas ordenadas. */
export const SETTING_GROUPS: { prefix: string; title: string }[] = [
	{ prefix: "min_build_", title: "Versión mínima obligatoria" },
	{ prefix: "pay_", title: "Formas de pago" },
	{ prefix: "errand_", title: "Mandados" },
	{ prefix: "service_", title: "Citas y servicios" },
	{ prefix: "delivery_", title: "Tarifa de envío (repartidor independiente)" },
	{ prefix: "fee_", title: "Comisiones de Coco" },
	{ prefix: "free_", title: "Cancelaciones sin costo" },
	{ prefix: "launch_", title: "Periodo gratis" },
	{ prefix: "billing_", title: "Cobranza" },
	{ prefix: "wait_", title: "Tiempo de espera" },
	{ prefix: "coco_", title: "Envío gratis patrocinado por Coco" },
	{ prefix: "zone_", title: "Zonas de cobertura" },
	{ prefix: "stamp_", title: "Tarjeta de sellos" },
	{ prefix: "kitchen_", title: "Comanda de cocina" },
	{ prefix: "ad_", title: "Anuncios" },
	{ prefix: "driver_", title: "Repartidores" },
	{ prefix: "offer_", title: "Ofertas" },
	{ prefix: "order_", title: "Pedidos" },
];

export const AUDIT_ACTIONS: Record<string, string> = {
	retry_refund: "Devolución a tarjeta reintentada",
	business_status: "Cambió el estado de un negocio",
	business_reinstate: "Reactivó un negocio",
	business_payment: "Registró el pago de un negocio",
	user_status: "Cambió el estado de una cuenta",
	free_shipping_sponsor: "Cambió quién patrocina el envío gratis de un negocio",
	balance_adjust: "Ajustó el saldo de un negocio",
	report_upheld: "Resolvió un reporte (procede)",
	report_dismissed: "Desestimó un reporte",
	setting: "Cambió un ajuste",
	driver_review: "Revisó una solicitud de repartidor",
	push_broadcast: "Envió un aviso push",
	municipality_fee: "Cambió la tarifa entre dos zonas",
	zone_warn: "Cambió la distancia de aviso de una zona",
	catalog_group: "Guardó un grupo de giros",
	catalog_category: "Guardó un giro",
	catalog_vehicle: "Guardó un tipo de vehículo",
	business_warned: "Advirtió a un negocio",
	content_hidden: "Ocultó contenido de un negocio",
	content_shown: "Volvió a mostrar contenido",
	content_removed: "Eliminó contenido de un negocio",
	content_report_closed: "Cerró un reporte de contenido",
	banned_word_added: "Agregó una palabra prohibida",
	banned_word_removed: "Quitó una palabra prohibida",
};
