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

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// "Lun, Mar, Mié · 09:00–17:00"
export const formatSchedule = (schedule: DriverSchedule | null) => {
	if (!schedule) return "Sin horario fijo";
	const days = WEEK_DAYS.filter((d) => schedule.days.includes(d.value))
		.map((d) => DAY_NAMES[d.value])
		.join(", ");
	return `${days} · ${schedule.start}–${schedule.end}`;
};
