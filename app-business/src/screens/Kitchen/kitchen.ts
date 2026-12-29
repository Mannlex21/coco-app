// Comanda de cocina: lo que devuelve `kitchen_feed` y sus reglas, sin pantalla (ver kitchen.test.mjs).

export type ItemState = "" | "prep" | "ready";

export interface KitchenItem {
	id: string;
	/** Solo en mesas: llegó después de la primera comanda, o lo quitaron y falta enterarse. */
	new?: boolean;
	removed?: boolean;
	name: string;
	quantity: number;
	note: string | null;
	section: string | null;
	modifiers: string[];
	attachment: boolean;
	state: ItemState | null;
}

export interface KitchenOrder {
	id: string;
	fulfillment: "delivery" | "pickup" | "table";
	table?: number;
	people?: number | null;
	waiter?: string | null;
	done: boolean;
	cancelled: boolean;
	can_return: boolean;
	accepted_at: string;
	scheduled_for: string | null;
	notes: string | null;
	deposit_pending: boolean;
	items: KitchenItem[];
}

export type KitchenFeed =
	| { state: "expired" | "waiting" | "off" }
	| { state: "ok"; business: string; screen: string; warn_min: number; late_min: number; orders: KitchenOrder[] };

/** Texto del QR de una pantalla sin vincular; la app solo acepta este formato. */
const QR_PREFIX = "coco-cocina:";
export const qrText = (code: string) => QR_PREFIX + code;
export const codeFromQr = (data: string) => (data.startsWith(QR_PREFIX) ? data.slice(QR_PREFIX.length) : null);

/** El QR con el que entra un empleado es un enlace: también sirve con la cámara del teléfono. */
export const LINK_URL = "coco.mannlex21.dev/store/business/link";
export const staffLink = (code: string) => `https://${LINK_URL}?c=${code}`;
export const codeFromStaffLink = (data: string) =>
	data.startsWith(`https://${LINK_URL}?c=`) ? data.slice(`https://${LINK_URL}?c=`.length) : null;

/** Tocar un producto: pendiente → preparando → listo → pendiente. */
export const nextState = (state: ItemState | null): ItemState => (state === "prep" ? "ready" : state === "ready" ? "" : "prep");

export const orderLabel = (order: Pick<KitchenOrder, "id" | "fulfillment" | "table">) =>
	order.fulfillment === "table"
		? `Mesa ${order.table}`
		: `${order.fulfillment === "pickup" ? "Recoger" : "Envío"} #${order.id.slice(0, 6).toUpperCase()}`;

export const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));

/** Color de la comanda según lo que lleva esperando, con los minutos que puso el dueño. */
export const waitTone = (minutes: number, warn: number, late: number) =>
	minutes >= late ? "late" : minutes >= warn ? "warn" : "ok";

/** «Agrupar»: cuánto falta preparar de cada producto (con sus extras) entre todas las comandas activas. */
export const totalsToPrepare = (orders: KitchenOrder[]) => {
	const totals = new Map<string, number>();
	for (const order of orders) {
		if (order.done || order.cancelled) continue;
		for (const item of order.items) {
			if (item.state === "ready" || item.removed) continue;
			const name = item.modifiers.length ? `${item.name} (${item.modifiers.join(", ")})` : item.name;
			totals.set(name, (totals.get(name) ?? 0) + item.quantity);
		}
	}
	return [...totals].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
};

const active = (orders: KitchenOrder[]) => orders.filter((o) => !o.done && !o.cancelled);

/** Cuántas comandas hay por preparar. */
export const pendingCount = (orders: KitchenOrder[]) => active(orders).length;

/** Para saber si entró algo (suena): la comanda, y en las mesas cada platillo, porque se suman a la misma tarjeta. */
export const pendingIds = (orders: KitchenOrder[]) =>
	active(orders).flatMap((o) => (o.fulfillment === "table" ? o.items.filter((i) => !i.removed).map((i) => i.id) : [o.id]));
