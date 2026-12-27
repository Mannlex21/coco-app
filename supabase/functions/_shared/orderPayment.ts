/** Comisión que Mercado Pago le cobra a Coco por un pago (viene en el propio pago). */
export const mpFee = (payment: { fee_details?: { type?: string; fee_payer?: string; amount?: number }[] }) =>
	Math.round(
		(payment.fee_details ?? [])
			.filter((f) => f.fee_payer !== "payer")
			.reduce((sum, f) => sum + Number(f.amount ?? 0), 0) * 100,
	) / 100;

type PayableOrder = {
	client_id: string;
	kind: string;
	total: number | string;
	delivery_cost: number | string;
	status: string;
	payment_method: string;
	card_paid_at: string | null;
};

/** Si quien llama puede pagar este pedido con tarjeta y cuánto. El monto sale del pedido, nunca de la app. */
export const orderCharge = (order: PayableOrder | null, userId: string): { paid: true } | { error: string; status: number } | { amount: number; errand: boolean } => {
	if (!order || order.client_id !== userId || order.payment_method !== "card") return { error: "Pedido no encontrado.", status: 404 };
	if (order.card_paid_at) return { paid: true };
	// Un mandado se paga cuando ya tiene repartidor, y solo la tarifa.
	const errand = order.kind === "errand";
	if (order.status !== (errand ? "assigned" : "pending")) return { error: "Este pedido ya no se puede pagar.", status: 409 };
	return { amount: Number(errand ? order.delivery_cost : order.total), errand };
};
