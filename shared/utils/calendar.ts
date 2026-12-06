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

export const formatLongDate = (date: Date) =>
	date.toLocaleDateString("es-MX", {
		weekday: "long",
		day: "numeric",
		month: "long",
	});

/** Hora de una cita en la zona del negocio (si el dispositivo no la soporta, en la local). */
export const formatTimeIn = (date: Date, timeZone?: string) => {
	const options = { hour: "2-digit", minute: "2-digit", hour12: false } as const;
	try {
		return date.toLocaleTimeString("es-MX", { ...options, timeZone });
	} catch {
		return date.toLocaleTimeString("es-MX", options);
	}
};
