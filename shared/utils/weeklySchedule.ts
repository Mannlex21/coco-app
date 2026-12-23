import type { WeeklySchedule } from "@coco/shared/core/entities";
import { formatClock } from "./calendar";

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

// "Lun, Mar, Mié · 9:00 am–5:00 pm"
export const formatSchedule = (schedule: WeeklySchedule | null) => {
	if (!schedule) return "Sin horario fijo";
	const days = WEEK_DAYS.filter((d) => schedule.days.includes(d.value))
		.map((d) => DAY_NAMES[d.value])
		.join(", ");
	return `${days} · ${formatClock(schedule.start)}–${formatClock(schedule.end)}`;
};

/** Misma regla que public.is_on_shift: ¿el horario cubre este momento en la zona dada? Sin horario = siempre. */
export const isOnShift = (schedule: WeeklySchedule | null, timeZone: string, now = new Date()) => {
	if (!schedule) return true;
	const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
	const get = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
	const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
	const prev = (dow + 6) % 7;
	const time = `${get("hour")}:${get("minute")}`;
	const { start, end } = schedule;
	if (start < end) return schedule.days.includes(dow) && time >= start && time < end;
	return (schedule.days.includes(dow) && time >= start) || (schedule.days.includes(prev) && time < end);
};
