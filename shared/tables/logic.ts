// Mesas: lógica pura (sin imports, para probarla con node). La base vuelve a calcular precios y reglas.

export interface FloorAccount {
	id: string;
	number: number;
	people: number | null;
	waiter_id: string | null;
	waiter_name: string | null;
	opened_at: string;
	bill_requested: boolean;
	total: number;
	pending_client: number;
	in_kitchen: number;
	ready: number;
}

export interface Floor {
	on: boolean;
	me: string;
	is_owner: boolean;
	can_charge: boolean;
	count: number;
	waiters: { id: string; name: string }[];
	accounts: FloorAccount[];
}

export interface AccountItem {
	id: string;
	name: string;
	quantity: number;
	unit_price: number;
	note: string | null;
	state: "client" | "sent" | "prep" | "ready" | "served";
	modifiers: string[];
}

export interface Account {
	id: string;
	number: number;
	people: number | null;
	waiter_id: string | null;
	waiter_name: string | null;
	status: "open" | "paid" | "cancelled";
	opened_at: string;
	bill_requested: boolean;
	total: number;
	items: AccountItem[];
}

/** Renglón por enviar (aún no está en la base). */
export interface Line {
	productId: string;
	variantId: string | null;
	name: string;
	note: string;
	modifiers: { name: string; groupId: string; price: number }[];
	quantity: number;
	/** Con extras; solo para mostrar. */
	unitPrice: number;
	max: number;
}

export type TableState = "free" | "confirm" | "ready" | "bill" | "kitchen" | "busy";

export const TABLE_LABELS: Record<TableState, string> = {
	free: "Libre",
	confirm: "Por confirmar",
	ready: "Comanda lista",
	bill: "Pide la cuenta",
	kitchen: "En cocina",
	busy: "Ocupada",
};

export const tableState = (a?: FloorAccount | null): TableState =>
	!a ? "free" : a.pending_client ? "confirm" : a.ready ? "ready" : a.bill_requested ? "bill" : a.in_kitchen ? "kitchen" : "busy";

/** Mismo producto, variante, extras y nota: se juntan en un renglón. */
export const lineKey = (l: Line) =>
	[l.productId, l.variantId ?? "", l.note, ...l.modifiers.map((m) => `${m.groupId}:${m.name}`).sort()].join("|");

/** Cambia la cantidad de un renglón; en 0 se quita. */
export const setQuantity = (lines: Line[], key: string, quantity: number) =>
	quantity <= 0
		? lines.filter((l) => lineKey(l) !== key)
		: lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(quantity, l.max) } : l));

export const addLine = (lines: Line[], line: Line) => {
	const key = lineKey(line);
	const same = lines.find((l) => lineKey(l) === key);
	return same ? setQuantity(lines, key, same.quantity + line.quantity) : [...lines, line];
};

export const linesTotal = (lines: Line[]) => Math.round(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;
export const linesCount = (lines: Line[]) => lines.reduce((s, l) => s + l.quantity, 0);

/** Lo que esperan las funciones de la base: qué se pidió, nunca cuánto cuesta. */
export const toItems = (lines: Line[]) =>
	lines.map((l) => ({
		product_id: l.productId,
		variant_id: l.variantId,
		quantity: l.quantity,
		note: l.note,
		modifiers: l.modifiers.map((m) => ({ name: m.name, group: m.groupId })),
	}));

/** Cambio de un pago en efectivo; null si no alcanza. */
export const change = (total: number, received: number) =>
	Number.isFinite(received) && received >= total ? Math.round((received - total) * 100) / 100 : null;

export const money = (n: number) => `$${n.toFixed(2)}`;

/** A dónde lleva el QR de una mesa: la página del cliente, sin cuenta. */
export const tableUrl = (code: string) => `https://coco.mannlex21.dev/store/customer/mesa?c=${code}`;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Los carteles para imprimir (diseno/comanda/09-cartel-de-mesa), uno por hoja. `path` es el QR en unidades de módulo. */
export const signsHtml = (business: string, signs: { number: number; size: number; path: string }[]) =>
	`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Carteles de mesa</title><style>
body{margin:0;font-family:system-ui,sans-serif;text-align:center;color:#111}
section{break-after:page;page-break-after:always;padding:64px 24px}
h1{font-size:64px;margin:16px 0}p{font-size:22px;margin:8px 0}svg{width:340px;height:340px}
</style></head><body>${signs
		.map(
			(s) => `<section><p>${escapeHtml(business)}</p><h1>Mesa ${s.number}</h1><svg viewBox="-2 -2 ${s.size + 4} ${s.size + 4}"><path d="${s.path}" fill="#000"/></svg><p><b>Escanea para ver el menú y pedir</b></p><p>Sin descargar nada. Pagas en el local.</p></section>`,
		)
		.join("")}</body></html>`;
