import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import { NO_DRIVER_CANCEL_REASON, type Order, type OrderStatus } from "@coco/shared/core/entities";
import type { ColorPalette } from "@coco/shared/config/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export const formatMoney = (amount: number) => `$${amount.toFixed(2)}`;

export const shortOrderId = (id: string) => id.slice(0, 6).toUpperCase();

// "sáb 12 dic, 16:00"
export const formatAppointment = (date: Date, timeZone?: string) => {
	const options = {
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	} as const;
	try {
		return date.toLocaleString("es-MX", { ...options, timeZone });
	} catch {
		return date.toLocaleString("es-MX", options);
	}
};

export const formatDateTime = (date: Date) =>
	date.toLocaleString("es-MX", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

interface StatusMeta {
	label: string;
	icon: IconName;
	fg: keyof ColorPalette;
	bg: keyof ColorPalette;
}

const STATUS_META: Record<OrderStatus, StatusMeta> = {
	pending: { label: "Esperando confirmación", icon: "time-outline", fg: "warning", bg: "warningLight" },
	accepted: { label: "Confirmado", icon: "checkmark-circle-outline", fg: "info", bg: "infoLight" },
	assigned: { label: "Repartidor asignado", icon: "bicycle-outline", fg: "info", bg: "infoLight" },
	in_transit: { label: "En camino", icon: "navigate-outline", fg: "clientBg", bg: "clientLight" },
	delivered: { label: "Entregado", icon: "checkmark-done-outline", fg: "success", bg: "successLight" },
	cancelled: { label: "Cancelado", icon: "close-circle-outline", fg: "error", bg: "errorLight" },
};

// Sin repartidor (recoger en tienda o cita) los estados se llaman distinto.
const NO_DRIVER_LABELS: Partial<Record<OrderStatus, Record<string, string>>> = {
	accepted: { pickup: "Preparando tu pedido", service: "Cita confirmada" },
	delivered: { pickup: "Entregado", service: "Realizada" },
};

// Un mandado "aceptado" aún no tiene repartidor: está buscándolo.
const ERRAND_LABELS: Partial<Record<OrderStatus, string>> = {
	accepted: "Buscando repartidor",
	assigned: "Repartidor en camino",
	in_transit: "Haciendo tu mandado",
	delivered: "Completado",
};

export const getStatusMeta = (order: Order): StatusMeta => {
	const meta = STATUS_META[order.status];
	if (order.kind === "errand") {
		if (order.status === "cancelled" && order.cancelledBy === "system")
			return { ...meta, label: "Nadie lo tomó", fg: "warning", bg: "warningLight" };
		const label = ERRAND_LABELS[order.status];
		return label ? { ...meta, label } : meta;
	}
	if (order.noShow) return { ...meta, label: "No asististe" };
	if (order.status === "cancelled" && order.cancelledBy === "system") {
		// Cita cancelada porque no se aceptó (o no se contestó) el nuevo horario que propuso el negocio.
		const label =
			order.cancellationReason === NO_DRIVER_CANCEL_REASON
				? "Sin repartidor"
				: /nuevo horario/i.test(order.cancellationReason ?? "")
					? "Nuevo horario sin aceptar"
					: "No fue atendido";
		return { ...meta, label, fg: "warning", bg: "warningLight" };
	}
	const label = NO_DRIVER_LABELS[order.status]?.[order.fulfillment];
	return label ? { ...meta, label } : meta;
};

export const isActiveOrder = (order: Order) =>
	["pending", "accepted", "assigned", "in_transit"].includes(order.status);
