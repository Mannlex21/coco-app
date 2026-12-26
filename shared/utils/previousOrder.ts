/** Lo que el cliente elige al confirmar y cambia lo que el negocio prepara. */
export interface OrderChoices {
	fulfillment?: string;
	paymentMethod?: string;
	addressId?: string | null;
	place?: string | null;
	/** Fecha del encargo o de la cita. */
	at?: string | Date | null;
}

const time = (value: OrderChoices["at"]) => (value ? new Date(value).getTime() : null);

/** ¿El pedido que ya había llegado coincide con lo elegido ahora? */
export const sameOrderChoices = (sent: OrderChoices, now: OrderChoices) =>
	sent.fulfillment === now.fulfillment &&
	sent.paymentMethod === now.paymentMethod &&
	sent.addressId === now.addressId &&
	sent.place === now.place &&
	time(sent.at) === time(now.at);
