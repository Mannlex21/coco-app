/** Cambio a devolver al cliente. null si lo entregado no alcanza (o no es un número). */
export const changeFor = (total: number, paid: number) => {
	if (!Number.isFinite(paid) || paid < total) return null;
	return Math.round((paid - total) * 100) / 100;
};
