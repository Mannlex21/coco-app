import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import { lineUnits } from "@coco/shared/core/productOptions";
import type { ColorPalette } from "@coco/shared/config/theme";
import type { ErrandPayment } from "@coco/shared/core/entities";
import { isOffer, type DriverOrder } from "@/hooks/useDriverStore";
import { formatDateTimeIn } from "@coco/shared/utils/calendar";

type IconName = ComponentProps<typeof Ionicons>["name"];

interface StatusMeta {
	label: string;
	icon: IconName;
	fg: keyof ColorPalette;
	bg: keyof ColorPalette;
}

export const DRIVER_STATUS_META: Record<"offer" | DriverOrder["status"], StatusMeta> = {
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
	ready: {
		label: "Listo para recoger",
		icon: "bag-check-outline",
		fg: "success",
		bg: "successLight",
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

export const getStatusMeta = (order: DriverOrder) => DRIVER_STATUS_META[isOffer(order) ? "offer" : order.status];

// ---------- Mandados ----------
export const isErrand = (order: DriverOrder) => order.kind === "errand";

export const ERRAND_PAYMENT_LABEL: Record<ErrandPayment, string> = {
	driver_advances: "Tú pones el dinero y el cliente te paga todo al recibir",
	driver_picks_up: "Pasas primero por el dinero con el cliente",
};

/** Título corto del pedido: el negocio o el tipo de mandado (`errandLabel` viene del catálogo). */
export const orderTitle = (order: DriverOrder, errandLabel?: (id: string | undefined) => string) =>
	isErrand(order) ? (errandLabel?.(order.errandType) ?? "Mandado") : order.businessName;

/**
 * Efectivo que el repartidor cobra al cliente al entregar. En un mandado donde ya recogió el
 * adelanto antes de salir, solo cobra la tarifa; en el resto, el total.
 */
export const amountToCollect = (order: DriverOrder) => {
	const card = order.paymentMethod === "card";
	if (card && !isErrand(order)) return 0;
	const due =
		isErrand(order) && order.errandPayment === "driver_picks_up" && order.subtotal > 0
			? order.deliveryCost
			: order.total;
	// En un mandado con tarjeta ya está pagada la tarifa; en efectivo quedan las compras y la espera.
	return card ? Math.max(0, due - (order.cardAmount ?? order.deliveryCost)) : due;
};

/**
 * Lo que el repartidor independiente se queda del efectivo: la tarifa de envío, incluso si es gratis
 * para el cliente. Con repartidor propio (sueldo del negocio) o en un mandado no aplica.
 */
export const driverShare = (order: DriverOrder) =>
	!isErrand(order) && order.driverType !== "business" ? order.driverFee : 0;

/**
 * Lo que el repartidor independiente entrega al negocio: el efectivo menos su parte, nunca negativo.
 * Hoy la base no deja que el envio gratis deje el efectivo por debajo de la tarifa (delivery_free_requires_fee_cover = 1),
 * asi que esto sale >= 0. Con ese ajuste en 0 (cobros con tarjeta/deposito) la diferencia es lo que el negocio le debe: ver businessOwesDriver.
 */
export const cashToBusiness = (order: DriverOrder) => Math.max(0, order.total - driverShare(order));

/** Lo que el negocio le debe al repartidor cuando el efectivo no alcanza para su tarifa (solo con delivery_free_requires_fee_cover = 0). */
export const businessOwesDriver = (order: DriverOrder) => Math.max(0, driverShare(order) - order.total);

/**
 * Efectivo que el repartidor independiente aun debe llevarle al negocio: el pedido ya termino con el cliente, pero la
 * rendicion sigue abierta hasta que el negocio confirma que lo recibio (cashConfirmedAt).
 */
export const owesCash = (order: DriverOrder) =>
	order.status === "delivered" &&
	order.paymentMethod === "cash" &&
	!isErrand(order) &&
	order.fulfillment === "delivery" &&
	order.driverType === "independent" &&
	order.paymentStatus === "paid" &&
	!order.cashConfirmedAt &&
	cashToBusiness(order) > 0;

/** «Yo lo pago y cobro al entregar»: el independiente le paga al negocio al recoger y ya no regresa. */
export const canPrepay = (order: DriverOrder) =>
	order.status === "assigned" &&
	!isErrand(order) &&
	order.fulfillment === "delivery" &&
	order.paymentMethod === "cash" &&
	order.driverType === "independent" &&
	!order.cashHandedAt &&
	!order.cashReportOpenAt &&
	cashToBusiness(order) > 0;

export const formatMoney = (amount: number) => `$${amount.toFixed(2)}`;

export const shortOrderId = (id: string) => id.slice(0, 6).toUpperCase();

export const countItems = (order: DriverOrder) => order.items.reduce((sum, item) => sum + lineUnits(item.quantity, item.measured), 0);

export const formatTimeAgo = (date: Date, now: number = Date.now()) => {
	const minutes = Math.floor((now - date.getTime()) / 60000);
	if (minutes < 1) return "Ahora";
	if (minutes < 60) return `Hace ${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `Hace ${hours} h`;
	return formatDateTimeIn(date, { day: "2-digit", month: "short" });
};
