import type { OpeningDay } from "../core/entities/Business";
import { formatDateTimeIn } from "./calendar";

const STEP_MINUTES = 30;
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Horas (cada 30 min) en que se puede recibir un encargo un día: dentro del horario de ese día de la semana y
 * no antes de `earliest`. Sin horario guardado, de 9 a 20 h. La base vuelve a validar el horario.
 */
export const scheduleSlots = (hours: OpeningDay[], dayStartMs: number, weekday: number, earliest: Date): Date[] => {
	const day = hours.find((h) => h.day === weekday);
	if (hours.length > 0 && (!day || day.isClosed)) return [];
	const open = day ? toMinutes(day.open) : 9 * 60;
	const close = day ? toMinutes(day.close) : 20 * 60;
	const end = close > open ? close : 24 * 60; // cierra pasada la medianoche: hasta el fin del día
	const slots: Date[] = [];
	for (let m = open; m < end; m += STEP_MINUTES) {
		const at = new Date(dayStartMs + m * 60_000);
		if (at >= earliest) slots.push(at);
	}
	return slots;
};

/** "sáb, 12 dic, 4:00 pm" en la hora del teléfono (el repartidor está en la misma zona que el pedido). */
export const formatScheduled = (date: Date) =>
	formatDateTimeIn(date, { weekday: "short", day: "numeric", month: "short" });
