/** Del aviso de RevenueCat a lo que hay que anotar en el saldo para anuncios. */
export type StoreEvent = { business: string; type: "purchase" | "refund"; transaction: string; amount: number | null };

type Payload = {
	event?: { type?: string; app_user_id?: string; product_id?: string; transaction_id?: string; environment?: string };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// El monto del paquete va en su identificador: saldo_100, saldo_200… (Android puede agregar «:plan»).
const PACK = /^saldo_(\d{1,5})(?::|$)/;

/** null = aviso que no mueve saldo (se responde 200 para que no lo repitan). */
export const storeEvent = (payload: Payload, allowSandbox: boolean): StoreEvent | null => {
	const e = payload?.event;
	const type = e?.type === "NON_RENEWING_PURCHASE" ? "purchase" : e?.type === "CANCELLATION" ? "refund" : null;
	if (!e || !type) return null;
	// Las compras de prueba no cuestan: en producción no dan saldo.
	if (e.environment !== "PRODUCTION" && !(allowSandbox && e.environment === "SANDBOX")) return null;
	const pack = PACK.exec(e.product_id ?? "");
	// El usuario de RevenueCat es el id del negocio: ni nombre ni correo.
	if (!pack || !UUID.test(e.app_user_id ?? "") || !e.transaction_id) return null;
	return { business: e.app_user_id!, type, transaction: e.transaction_id, amount: type === "purchase" ? Number(pack[1]) : null };
};
