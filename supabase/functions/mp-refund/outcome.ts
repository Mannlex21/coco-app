/** Qué hacer con una devolución según la respuesta de Mercado Pago; null = sigue pendiente y el cron la reintenta. */
export const refundOutcome = (ok: boolean, status: number) =>
	ok
		? "refunded"
		: // Error pasajero: servidor, demasiadas peticiones o llave vencida.
			status >= 500 || status === 429 || status === 401
			? null
			: "refund_failed";
