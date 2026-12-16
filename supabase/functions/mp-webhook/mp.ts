const UUID = /^([bd]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** `b:<negocio>` o `d:<repartidor>`, como lo manda mp-checkout. */
export const externalAccount = (reference: unknown) => {
	const match = typeof reference === "string" ? UUID.exec(reference) : null;
	if (!match) return null;
	return { business: match[1] === "b" ? match[2] : null, driver: match[1] === "d" ? match[2] : null };
};

/** Firma de Mercado Pago: `x-signature: ts=...,v1=HMAC_SHA256("id:..;request-id:..;ts:..;")`. */
export const validSignature = async (secret: string, header: string, requestId: string, dataId: string) => {
	const parts = Object.fromEntries(header.split(",").map((p) => p.split("=").map((s) => s.trim())));
	if (!secret || !parts.ts || !/^[0-9a-f]{64}$/.test(parts.v1 ?? "")) return false;
	const manifest =
		(dataId ? `id:${dataId.toLowerCase()};` : "") +
		(requestId ? `request-id:${requestId};` : "") +
		`ts:${parts.ts};`;
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["verify"],
	);
	const signature = Uint8Array.from(parts.v1.match(/../g)!, (h: string) => parseInt(h, 16));
	return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(manifest));
};
