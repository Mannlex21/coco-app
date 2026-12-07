const MONEY = new Intl.NumberFormat("es-MX", {
	style: "currency",
	currency: "MXN",
	maximumFractionDigits: 2,
});

export const money = (n: number | null | undefined) => MONEY.format(Number(n ?? 0));

export const num = (n: number | null | undefined) => String(Number(n ?? 0));

const DATE = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("es-MX", {
	day: "2-digit",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
});

export const fmtDate = (iso: string | null | undefined) => (iso ? DATE.format(new Date(iso)) : "—");
export const fmtDateTime = (iso: string | null | undefined) =>
	iso ? DATE_TIME.format(new Date(iso)) : "—";

/** YYYY-MM-DD en hora local (las funciones de ingresos reciben fechas, no instantes). */
export const isoDay = (d: Date) => {
	const p = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const initials = (name: string | null | undefined) =>
	(name ?? "?")
		.split(" ")
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0])
		.join("")
		.toUpperCase() || "?";

/** Convierte "12.5" o "12,5" en número; NaN si no lo es. */
export const parseAmount = (raw: string) => Number(raw.replace(",", ".").trim());
