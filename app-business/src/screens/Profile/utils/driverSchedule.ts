import type { DriverSchedule } from "@coco/shared/core/entities";

// Orden de la semana para mostrar (lunes primero); el valor es el día de la base (0 = domingo).
export const WEEK_DAYS = [
	{ value: 1, label: "L" },
	{ value: 2, label: "M" },
	{ value: 3, label: "X" },
	{ value: 4, label: "J" },
	{ value: 5, label: "V" },
	{ value: 6, label: "S" },
	{ value: 0, label: "D" },
];

// Zonas de México que acepta la base (businesses_timezone_check).
export const TIMEZONE_OPTIONS = [
	{
		label: "Centro (CDMX, Jalisco, Yucatán...)",
		value: "America/Mexico_City",
	},
	{ label: "Pacífico (Nayarit, Sinaloa, BCS...)", value: "America/Mazatlan" },
	{ label: "Sonora", value: "America/Hermosillo" },
	{ label: "Noroeste (Baja California)", value: "America/Tijuana" },
	{ label: "Sureste (Quintana Roo)", value: "America/Cancun" },
];

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const isValidTime = (value: string) =>
	/^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// "Lun, Mar, Mié · 09:00–17:00"
export const formatSchedule = (schedule: DriverSchedule | null) => {
	if (!schedule) return "Sin horario fijo";
	const days = WEEK_DAYS.filter((d) => schedule.days.includes(d.value))
		.map((d) => DAY_NAMES[d.value])
		.join(", ");
	return `${days} · ${schedule.start}–${schedule.end}`;
};

// Escribe "0900" y lo muestra como "09:00".
export const formatTimeInput = (raw: string) => {
	const digits = raw.replace(/\D/g, "").slice(0, 4);
	return digits.length > 2
		? `${digits.slice(0, 2)}:${digits.slice(2)}`
		: digits;
};
