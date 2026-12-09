export const MONTHS_ES = [
	"Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
	"Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
export const WEEKDAYS_ES = ["D", "L", "M", "M", "J", "V", "S"];

const pad = (n: number) => String(n).padStart(2, "0");

/** "AAAA-MM-DD" en la hora local del dispositivo. */
export const dayKey = (date: Date) =>
	`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const startOfDay = (date: Date) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Semanas (domingo a sábado) de un mes; null en los huecos de los extremos. */
export const monthGrid = (year: number, month: number): (Date | null)[][] => {
	const first = new Date(year, month, 1);
	const total = new Date(year, month + 1, 0).getDate();
	const cells: (Date | null)[] = [
		...Array(first.getDay()).fill(null),
		...Array.from({ length: total }, (_, i) => new Date(year, month, i + 1)),
	];
	while (cells.length % 7 !== 0) cells.push(null);
	const weeks: (Date | null)[][] = [];
	for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
	return weeks;
};

/** Solo la primera letra en mayúscula ("Mié 9 dic", no "Mié 9 De Dic"). */
export const capitalizeFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const formatLongDate = (date: Date) =>
	capitalizeFirst(
		date.toLocaleDateString("es-MX", {
			weekday: "long",
			day: "numeric",
			month: "long",
		}),
	);

// ── Zona horaria del negocio ────────────────────────────────────────────────
// Las citas y los reportes del negocio se leen siempre en su zona, no en la del teléfono.

type ZonedParts = { y: number; m: number; d: number; h: number; mi: number; s: number };

const zonedParts = (date: Date, timeZone?: string): ZonedParts => {
	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		}).formatToParts(date);
		const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
		return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, mi: get("minute"), s: get("second") };
	} catch {
		return {
			y: date.getFullYear(),
			m: date.getMonth() + 1,
			d: date.getDate(),
			h: date.getHours(),
			mi: date.getMinutes(),
			s: date.getSeconds(),
		};
	}
};

/** "AAAA-MM-DD" del día en que cae `date` en la zona `timeZone`. */
export const dayKeyIn = (date: Date, timeZone?: string) => {
	const { y, m, d } = zonedParts(date, timeZone);
	return `${y}-${pad(m)}-${pad(d)}`;
};

/** El día de hoy en `timeZone`, como fecha local a medianoche (la que usa MonthCalendar). */
export const todayIn = (timeZone?: string, now = new Date()) => {
	const { y, m, d } = zonedParts(now, timeZone);
	return new Date(y, m - 1, d);
};

const zoneOffsetMs = (date: Date, timeZone?: string) => {
	const { y, m, d, h, mi, s } = zonedParts(date, timeZone);
	return Date.UTC(y, m - 1, d, h, mi, s) - Math.floor(date.getTime() / 1000) * 1000;
};

/** Instante (ms) en que empieza el día de `date` en `timeZone`. */
export const zonedDayStart = (date: Date, timeZone?: string) => {
	const { y, m, d } = zonedParts(date, timeZone);
	return Date.UTC(y, m - 1, d) - zoneOffsetMs(date, timeZone);
};

/** Instante (ms) en que empieza el mes de `date` en `timeZone`, `monthsBack` meses atrás. */
export const zonedMonthStart = (date: Date, timeZone?: string, monthsBack = 0) => {
	const { y, m } = zonedParts(date, timeZone);
	return Date.UTC(y, m - 1 - monthsBack, 1) - zoneOffsetMs(date, timeZone);
};

/** Día de la semana (0 = domingo) de `date` en `timeZone`. */
export const zonedWeekday = (date: Date, timeZone?: string) => {
	const { y, m, d } = zonedParts(date, timeZone);
	return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** Hora de una cita en la zona del negocio (si el dispositivo no la soporta, en la local). */
export const formatTimeIn = (date: Date, timeZone?: string) => {
	const options = { hour: "2-digit", minute: "2-digit", hour12: false } as const;
	try {
		return date.toLocaleTimeString("es-MX", { ...options, timeZone });
	} catch {
		return date.toLocaleTimeString("es-MX", options);
	}
};
