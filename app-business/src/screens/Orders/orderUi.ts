import type { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { lineUnits } from "@coco/shared/core/productOptions";
import { NO_DRIVER_CANCEL_REASON, type Order, type OrderStatus } from "@coco/shared/core/entities";
import type { ColorPalette } from "@coco/shared/config/theme";
import { capitalizeFirst, formatDateTimeIn } from "@coco/shared/utils/calendar";

export type OrdersTab = "new" | "active" | "missed" | "history";

// Cancelado automáticamente porque el negocio no respondió a tiempo (no los que aceptó y nadie quiso llevar).
export const isMissedOrder = (order: Order) =>
	order.status === "cancelled" && order.cancelledBy === "system" && order.cancellationReason !== NO_DRIVER_CANCEL_REASON;

export const ORDER_TABS: {
	id: OrdersTab;
	title: string;
	matches: (order: Order) => boolean;
}[] = [
	{ id: "new", title: "Nuevos", matches: (o) => o.status === "pending" },
	{
		id: "active",
		title: "En curso",
		matches: (o) =>
			["accepted", "ready", "assigned", "in_transit"].includes(o.status),
	},
	{ id: "missed", title: "No aceptados", matches: isMissedOrder },
	{
		id: "history",
		title: "Historial",
		matches: (o) =>
			(o.status === "delivered" || o.status === "cancelled") &&
			!isMissedOrder(o),
	},
];

type IconName = ComponentProps<typeof Ionicons>["name"];

export const ORDER_STATUS_META: Record<
	OrderStatus,
	{
		label: string;
		icon: IconName;
		fg: keyof ColorPalette;
		bg: keyof ColorPalette;
	}
> = {
	pending: {
		label: "Nuevo",
		icon: "notifications-outline",
		fg: "warning",
		bg: "warningLight",
	},
	accepted: {
		label: "Confirmado",
		icon: "checkmark-circle-outline",
		fg: "info",
		bg: "infoLight",
	},
	ready: {
		label: "Listo para recoger",
		icon: "bag-check-outline",
		fg: "success",
		bg: "successLight",
	},
	assigned: {
		label: "Repartidor asignado",
		icon: "bicycle-outline",
		fg: "info",
		bg: "infoLight",
	},
	in_transit: {
		label: "En camino",
		icon: "navigate-outline",
		fg: "businessBg",
		bg: "businessLight",
	},
	delivered: {
		label: "Entregado",
		icon: "checkmark-done-outline",
		fg: "success",
		bg: "successLight",
	},
	cancelled: {
		label: "Cancelado",
		icon: "close-circle-outline",
		fg: "error",
		bg: "errorLight",
	},
};

export const MISSED_STATUS_META: (typeof ORDER_STATUS_META)[OrderStatus] = {
	label: "No aceptado",
	icon: "time-outline",
	fg: "warning",
	bg: "warningLight",
};

// Sin repartidor (recoger en tienda o cita) los estados se llaman distinto.
const NO_DRIVER_LABELS: Partial<Record<OrderStatus, Record<string, string>>> = {
	accepted: { pickup: "Preparando", service: "Cita confirmada" },
	delivered: { pickup: "Entregado", service: "Realizada" },
};

export const getOrderStatusMeta = (order: Order) => {
	if (isMissedOrder(order)) return MISSED_STATUS_META;
	const meta = ORDER_STATUS_META[order.status];
	if (order.noShow) return { ...meta, label: "No asistió" };
	if (order.depositRefund === "pending")
		return { ...MISSED_STATUS_META, label: order.fulfillment === "service" ? "Devolver apartado" : "Devolver anticipo" };
	if (
		order.status === "cancelled" &&
		order.cancelledBy === "system" &&
		order.depositAmount > 0 &&
		!order.depositPaidAt
	)
		return { ...MISSED_STATUS_META, label: order.fulfillment === "service" ? "Apartado vencido" : "Anticipo vencido" };
	const label = NO_DRIVER_LABELS[order.status]?.[order.fulfillment];
	return label ? { ...meta, label } : meta;
};

// "Sáb 12 dic, 16:00" (en la zona del negocio)
export const formatAppointment = (date: Date, timeZone?: string) =>
	capitalizeFirst(formatDateTimeIn(date, { weekday: "short", day: "numeric", month: "short" }, timeZone));

export const CANCEL_REASONS = [
	"Producto agotado",
	"Fuera de horario",
	"Zona de entrega muy lejana",
	"Sin repartidor disponible",
];

/**
 * Efectivo de un repartidor independiente que el negocio aun no confirma: el total menos su tarifa. La rendicion se
 * cierra cuando el negocio confirma que lo recibio (cashConfirmedAt).
 */
export const cashDueFromDriver = (order: Order) =>
	// Entregado y cobrado, o pagado por adelantado al recoger.
	(order.status === "delivered"
		? order.paymentStatus === "paid"
		: (order.status === "assigned" || order.status === "in_transit") && !!order.cashHandedAt) &&
	order.paymentMethod === "cash" &&
	order.kind === "business" &&
	order.fulfillment === "delivery" &&
	order.driverType === "independent" &&
	!order.cashConfirmedAt
		? Math.max(0, order.total - order.driverFee)
		: 0;

export const formatMoney = (amount: number) => `$${amount.toFixed(2)}`;

export const shortOrderId = (id: string) => id.slice(0, 6).toUpperCase();

export const formatTimeAgo = (date: Date, now: number = Date.now(), timeZone?: string) => {
	const minutes = Math.floor((now - date.getTime()) / 60000);
	if (minutes < 1) return "Ahora";
	if (minutes < 60) return `Hace ${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `Hace ${hours} h`;
	return formatDateTimeIn(date, { day: "2-digit", month: "short" }, timeZone);
};

/** "6:30" (minutos:segundos) por debajo de una hora; "5 h 42 min" cuando falta más (citas). */
export const formatCountdown = (remainingMs: number) => {
	const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
	const minutes = Math.floor(totalSeconds / 60);
	if (minutes >= 60) {
		const rest = minutes % 60;
		return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
	}
	const seconds = totalSeconds % 60;
	return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

export const countItems = (order: Order) =>
	order.items.reduce((sum, item) => sum + lineUnits(item.quantity, item.measured), 0);
