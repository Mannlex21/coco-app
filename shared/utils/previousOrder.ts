/** Lo último que se envió con cada número de solicitud. */
const sent = new Map<string, string>();

/** ¿Se reintenta con algo distinto? Entonces hay que ver si el intento anterior llegó. */
export const changedSinceSent = (requestId: string, data: unknown) => {
	const before = sent.get(requestId);
	return before !== undefined && before !== JSON.stringify(data);
};

export const rememberSent = (requestId: string, data: unknown) => void sent.set(requestId, JSON.stringify(data));
