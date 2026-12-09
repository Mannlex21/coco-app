/**
 * Identificador v4 para marcar una solicitud (p. ej. crear un pedido). Se genera una vez por intento
 * del usuario y se reutiliza en los reintentos, para que la base no cree el pedido dos veces.
 * No necesita ser criptográficamente seguro: solo único para el mismo cliente.
 */
export const newRequestId = (): string =>
	"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
		const r = Math.floor(Math.random() * 16);
		return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
	});
