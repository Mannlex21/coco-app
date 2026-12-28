import type { Order } from "@coco/shared/core/entities";
import { addDays, formatTimeIn } from "@coco/shared/utils/calendar";
import { isMissedOrder } from "@/screens/Orders/orderUi";

export type AgendaTab =
	| "calendar"
	| "upcoming"
	| "history"
	| "cancelled"
	| "missed"
	| "noShow";

/** Lo que va en la Agenda: citas y pedidos con fecha de entrega (encargos). */
export const isScheduled = (o: Order) => !!o.scheduledFor;

export const AGENDA_TABS: { id: AgendaTab; title: string }[] = [
	{ id: "calendar", title: "Calendario" },
	{ id: "upcoming", title: "Próximos" },
	{ id: "history", title: "Historial" },
	{ id: "cancelled", title: "Cancelados" },
	{ id: "missed", title: "No aceptados" },
	{ id: "noShow", title: "No asistió" },
];

export const EMPTY_AGENDA: Record<AgendaTab, { title: string; description: string }> = {
	calendar: { title: "Nada para ese día", description: "Elige otro día del calendario." },
	upcoming: {
		title: "Nada próximo",
		description: "Las citas y los encargos del rango elegido aparecerán aquí.",
	},
	history: { title: "Aún no hay historial", description: "Las citas realizadas y los encargos entregados se guardan aquí." },
	cancelled: { title: "Sin cancelaciones", description: "Aquí verás lo cancelado por ti o por el cliente." },
	missed: { title: "Sin solicitudes vencidas", description: "Las solicitudes que no confirmaste a tiempo o cuyo apartado no se pagó a tiempo aparecen aquí." },
	noShow: { title: "Sin inasistencias", description: "Las citas a las que el cliente no llegó aparecen aquí." },
};

/** Clasifica una cita o un encargo en una pestaña (el calendario muestra las que no se cancelaron). */
export const agendaMatches = (tab: AgendaTab, o: Order, days: number, now = new Date()) => {
	switch (tab) {
		case "upcoming":
			// Las solicitudes por confirmar salen siempre (son las que requieren respuesta); las
			// confirmadas, dentro del rango, e incluidas las que ya pasaron: falta cerrarlas o marcar inasistencia.
			return (
				o.status === "pending" ||
				((o.status === "accepted" || o.status === "ready" || o.status === "in_transit") && o.scheduledFor! <= addDays(now, days))
			);
		case "history":
			return o.status === "delivered";
		case "cancelled":
			return o.status === "cancelled" && !o.noShow && !isMissedOrder(o);
		case "missed":
			return isMissedOrder(o);
		case "noShow":
			return o.noShow;
		case "calendar":
			return o.status !== "cancelled";
	}
};

export const formatDeposit = (o: Order, timeZone?: string) =>
	o.depositAmount <= 0
		? null
		: o.depositPaidAt
			? `Apartado $${o.depositAmount.toFixed(0)} recibido`
			: o.depositReportedAt
				? `Apartado $${o.depositAmount.toFixed(0)} · el cliente avisó que ya depositó`
				: `Apartado $${o.depositAmount.toFixed(0)} pendiente${
						o.depositDueAt && o.status !== "cancelled"
							? ` · vence ${formatTimeIn(o.depositDueAt, timeZone)}`
							: ""
					}`;
