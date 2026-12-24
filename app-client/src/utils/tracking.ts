import type { Order } from "@coco/shared/core/entities";
import { formatTimeIn } from "@coco/shared/utils/calendar";
import { formatDateTime } from "@/utils/orderUi";

/** Pedidos a domicilio en curso: se siguen en «Seguir mi pedido». Con anticipo por pagar, primero el detalle. */
export const isTrackable = (o: Order) =>
	o.kind !== "errand" &&
	o.fulfillment === "delivery" &&
	["pending", "accepted", "assigned", "in_transit"].includes(o.status) &&
	!(o.depositAmount > 0 && !o.depositPaidAt && !o.depositReportedAt);

export interface TrackingStatus {
	title: string;
	message: string;
	/** Pasos cumplidos de 4: enviado, confirmado, en camino, entregado. */
	step: number;
	/** Aún falta que alguien responda. */
	waiting: boolean;
}

export const trackingStatus = (o: Order): TrackingStatus => {
	switch (o.status) {
		case "pending":
			if (o.paymentMethod === "card" && !o.cardPaidAt) {
				return { title: "Falta tu pago", message: "El negocio verá tu pedido cuando se cobre.", step: 0, waiting: false };
			}
			return {
				title: "Esperando al negocio",
				message: o.expiresAt
					? `Te avisamos en cuanto confirme. Si no responde antes de las ${formatTimeIn(o.expiresAt)}, se cancela solo.`
					: "Te avisamos en cuanto confirme tu pedido.",
				step: 1,
				waiting: true,
			};
		case "accepted":
			return o.scheduledFor
				? { title: "Encargo confirmado", message: `Es para el ${formatDateTime(o.scheduledFor)}.`, step: 2, waiting: false }
				: { title: "Preparando tu pedido", message: "En cuanto haya repartidor lo verás aquí.", step: 2, waiting: true };
		case "assigned":
			return { title: "Tu repartidor va por tu pedido", message: "Ya tienes repartidor asignado.", step: 2, waiting: false };
		case "in_transit":
			return { title: "Tu pedido va en camino", message: "Ten a la mano tu código de entrega y tu pago.", step: 3, waiting: false };
		case "delivered":
			return { title: "Pedido entregado", message: "¡Que lo disfrutes!", step: 4, waiting: false };
		default:
			return { title: "Pedido cancelado", message: o.cancellationReason ?? "Revisa el detalle para saber más.", step: 0, waiting: false };
	}
};
