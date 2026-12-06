/** Cambio a devolver al cliente. null si lo entregado no alcanza (o no es un número). */
export const changeFor = (total: number, paid: number) => {
	if (!Number.isFinite(paid) || paid < total) return null;
	return Math.round((paid - total) * 100) / 100;
};

/** Interpreta lo que escribe el repartidor ("200", "200.50", "1,000"). NaN si no es válido. */
export const parseAmount = (text: string) =>
	Number.parseFloat(text.replace(/,/g, "").trim());
