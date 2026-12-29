/** Permisos de un trabajador de negocio (casillas sueltas; el dueño tiene todos). */
export type StaffPermission =
	| "orders_view"
	| "orders_respond"
	| "orders_advance"
	| "orders_assign"
	| "orders_cancel"
	| "deposit_manage"
	| "client_report"
	| "catalog_view"
	| "catalog_edit"
	| "prices_edit"
	| "business_toggle"
	| "hours_edit"
	| "sales_view"
	| "reviews_view"
	| "drivers_manage"
	| "tables_serve"
	| "tables_charge";

/** Avisos del negocio que el trabajador puede recibir (los activa el dueño). */
export type StaffNotifyTopic = "orders_new" | "orders_updates" | "drivers";

import type { WeeklySchedule } from "@coco/shared/core/entities/WeeklySchedule";

export type StaffStatus = "pending" | "active" | "suspended";

export interface PermissionItem {
	key: StaffPermission;
	label: string;
	description: string;
}

export interface PermissionGroup {
	title: string;
	items: PermissionItem[];
}

// Agrupadas para la pantalla del dueño. Debe coincidir con business_set_staff_access (base).
export const PERMISSION_GROUPS: PermissionGroup[] = [
	{
		title: "Pedidos y agenda",
		items: [
			{ key: "orders_view", label: "Ver pedidos y agenda", description: "Ve los pedidos, citas y a los clientes que los hicieron." },
			{ key: "orders_respond", label: "Aceptar, rechazar y reprogramar", description: "Responde pedidos nuevos y propone o cambia la hora de una cita." },
			{ key: "orders_advance", label: "Avanzar y cerrar pedidos", description: "Marca entregado, completa servicios, registra inasistencias y libera el NIP." },
			{ key: "orders_assign", label: "Asignar repartidores", description: "Elige quién reparte un pedido o lo libera." },
			{ key: "orders_cancel", label: "Cancelar pedidos aceptados", description: "Cancela pedidos ya aceptados o en reparto." },
			{ key: "deposit_manage", label: "Apartados y reembolsos", description: "Confirma el apartado recibido y el reembolso al cliente." },
			{ key: "client_report", label: "Reportar clientes", description: "Levanta reportes contra un cliente." },
		],
	},
	{
		title: "Catálogo",
		items: [
			{ key: "catalog_view", label: "Ver catálogo", description: "Consulta productos, secciones y extras." },
			{ key: "catalog_edit", label: "Editar catálogo", description: "Crea y edita productos, secciones y extras, y los marca agotados." },
			{ key: "prices_edit", label: "Cambiar precios", description: "Cambia el precio de productos y extras." },
		],
	},
	{
		title: "Negocio",
		items: [
			{ key: "business_toggle", label: "Abrir y cerrar el negocio", description: "Cambia entre abierto y cerrado." },
			{ key: "hours_edit", label: "Editar horario", description: "Cambia el horario de atención." },
			{ key: "sales_view", label: "Ver ventas y estadísticas", description: "Ve los resúmenes del inicio." },
			{ key: "reviews_view", label: "Ver reseñas", description: "Lee las reseñas de los clientes." },
		],
	},
	{
		title: "Mesas",
		items: [
			{ key: "tables_serve", label: "Atender mesas", description: "Abre mesas, toma la orden y la manda a cocina. Ve solo sus mesas y las de los demás sin modificarlas." },
			{ key: "tables_charge", label: "Cobrar mesas", description: "Cobra en efectivo o terminal, y quita o cierra lo que ya se envió a cocina." },
		],
	},
	{
		title: "Equipo",
		items: [
			{ key: "drivers_manage", label: "Gestionar repartidores", description: "Invita, edita y quita repartidores." },
		],
	},
];

export const NOTIFY_TOPICS: { key: StaffNotifyTopic; label: string; description: string }[] = [
	{ key: "orders_new", label: "Pedidos nuevos", description: "Cuando llega un pedido o una cita. Requiere ver pedidos." },
	{ key: "orders_updates", label: "Cambios en pedidos", description: "Apartados, reportes del cliente y reprogramaciones. Requiere ver pedidos." },
	{ key: "drivers", label: "Repartidores", description: "Invitaciones, liberaciones y problemas en reparto. Requiere gestionar o asignar repartidores." },
];

/** Dependencias que la base normaliza al guardar; la app las aplica al marcar para que se vea igual. */
export const PERMISSION_REQUIRES: Partial<Record<StaffPermission, StaffPermission>> = {
	orders_respond: "orders_view",
	orders_advance: "orders_view",
	orders_assign: "orders_view",
	orders_cancel: "orders_view",
	deposit_manage: "orders_view",
	client_report: "orders_view",
	prices_edit: "catalog_edit",
	tables_charge: "tables_serve",
	catalog_edit: "catalog_view",
};

/** Trabajador visto por el dueño. */
export interface BusinessStaffMember {
	id: string;
	userId: string;
	name: string;
	phone: string;
	status: StaffStatus;
	permissions: Partial<Record<StaffPermission, boolean>>;
	notify: Partial<Record<StaffNotifyTopic, boolean>>;
	/** Horario laboral en la zona del negocio; null = sin horario fijo. */
	schedule: WeeklySchedule | null;
	createdAt: Date;
}

/** Vínculo de la cuenta actual como trabajador de un negocio (cualquier estado). */
export interface MyStaffMembership {
	id: string;
	businessId: string;
	businessName: string;
	/** Zona horaria del negocio: con ella se lee el horario. */
	timezone: string;
	schedule: WeeklySchedule | null;
	status: StaffStatus;
	permissions: Partial<Record<StaffPermission, boolean>>;
	suspendedNote: string | null;
}

export interface BusinessActivityEntry {
	id: string;
	actorName: string;
	action: string;
	orderId: string | null;
	detail: Record<string, any>;
	createdAt: Date;
}
