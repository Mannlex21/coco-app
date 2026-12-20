/** Comisión que Mercado Pago le cobra a Coco por un pago (viene en el propio pago). */
export const mpFee = (payment: { fee_details?: { type?: string; fee_payer?: string; amount?: number }[] }) =>
	Math.round(
		(payment.fee_details ?? [])
			.filter((f) => f.fee_payer !== "payer")
			.reduce((sum, f) => sum + Number(f.amount ?? 0), 0) * 100,
	) / 100;
