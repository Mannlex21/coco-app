import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import type { ColorPalette } from "@coco/shared/config/theme";
import { isOffer, type DriverOrder } from "@/hooks/useDriverStore";

type IconName = ComponentProps<typeof Ionicons>["name"];

interface StatusMeta {
	label: string;
	icon: IconName;
	fg: keyof ColorPalette;
	bg: keyof ColorPalette;
}

export const DRIVER_STATUS_META: Record<
	"offer" | DriverOrder["status"],
	StatusMeta
> = {
	offer: {
		label: "Disponible",
		icon: "megaphone-outline",
		fg: "warning",
		bg: "warningLight",
	},
	pending: {
		label: "Nuevo",
		icon: "time-outline",
		fg: "warning",
		bg: "warningLight",
	},
	accepted: {
		label: "Sin repartidor",
		icon: "time-outline",
		fg: "info",
		bg: "infoLight",
	},
	assigned: {
		label: "Por recoger",
		icon: "bag-handle-outline",
		fg: "info",
		bg: "infoLight",
	},
	in_transit: {
		label: "En camino",
		icon: "navigate-outline",
		fg: "driverBg",
		bg: "warningLight",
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

export const getStatusMeta = (order: DriverOrder) =>
	DRIVER_STATUS_META[isOffer(order) ? "offer" : order.status];

export const formatMoney = (amount: number) => `$${amount.toFixed(2)}`;

export const shortOrderId = (id: string) => id.slice(0, 6).toUpperCase();

export const countItems = (order: DriverOrder) =>
	order.items.reduce((sum, item) => sum + item.quantity, 0);

export const formatTimeAgo = (date: Date, now: number = Date.now()) => {
	const minutes = Math.floor((now - date.getTime()) / 60000);
	if (minutes < 1) return "Ahora";
	if (minutes < 60) return `Hace ${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `Hace ${hours} h`;
	return date.toLocaleDateString("es-MX", {
		day: "2-digit",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
};

// ---------- Estadísticas (entregas del repartidor) ----------
export interface PeriodStats {
	deliveries: number;
	// Tarifas de envío de las entregas como independiente (las de un negocio propio
	// se pactan fuera de la app).
	independentEarnings: number;
}

export type StatsPeriod = "today" | "week" | "month";

const DAY_MS = 86_400_000;

export const computeStats = (
	orders: DriverOrder[],
	now = new Date(),
): Record<StatsPeriod, PeriodStats> => {
	const today = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	const since: Record<StatsPeriod, number> = {
		today,
		week: today - ((now.getDay() + 6) % 7) * DAY_MS, // desde el lunes
		month: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
	};
	const stats: Record<StatsPeriod, PeriodStats> = {
		today: { deliveries: 0, independentEarnings: 0 },
		week: { deliveries: 0, independentEarnings: 0 },
		month: { deliveries: 0, independentEarnings: 0 },
	};

	for (const o of orders) {
		if (o.status !== "delivered" || !o.deliveredAt) continue;
		const at = o.deliveredAt.getTime();
		for (const key of ["today", "week", "month"] as const) {
			if (at < since[key]) continue;
			stats[key].deliveries += 1;
			if (o.driverType === "independent") {
				stats[key].independentEarnings += o.deliveryCost;
			}
		}
	}
	return stats;
};
