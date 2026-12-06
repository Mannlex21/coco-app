import type { Order } from "@coco/shared/core/entities";
import { addDays } from "@coco/shared/utils/calendar";
import { isMissedOrder } from "@/screens/Orders/orderUi";

export type AgendaTab =
	| "calendar"
	| "upcoming"
	| "history"
	| "cancelled"
	| "missed"
	| "noShow";

export const isAppointment = (o: Order) => o.fulfillment === "service" && !!o.scheduledFor;

export const AGENDA_TABS: { id: AgendaTab; title: string }[] = [
	{ id: "calendar", title: "Calendario" },
	{ id: "upcoming", title: "Próximos" },
	{ id: "history", title: "Historial" },
	{ id: "cancelled", title: "Cancelados" },
	{ id: "missed", title: "No aceptados" },
	{ id: "noShow", title: "No asistió" },
];

export const EMPTY_AGENDA: Record<AgendaTab, { title: string; description: string }> = {
	calendar: { title: "Sin citas ese día", description: "Elige otro día del calendario." },
	upcoming: {
		title: "Sin citas próximas",
		description: "Las solicitudes y citas confirmadas del rango elegido aparecerán aquí.",
	},
	history: { title: "Aún no hay historial", description: "Las citas realizadas se guardan aquí." },
	cancelled: { title: "Sin citas canceladas", description: "Aquí verás las citas canceladas por ti o por el cliente." },
	missed: { title: "Sin solicitudes vencidas", description: "Las solicitudes que no confirmaste a tiempo o cuyo apartado no se pagó a tiempo aparecen aquí." },
	noShow: { title: "Sin inasistencias", description: "Las citas a las que el cliente no llegó aparecen aquí." },
};

/** Clasifica una cita en una pestaña (el calendario muestra las que no se cancelaron). */
export const agendaMatches = (tab: AgendaTab, o: Order, days: number, now = new Date()) => {
	switch (tab) {
		case "upcoming":
			// Incluye las confirmadas cuya hora ya pasó: falta cerrarlas o marcar inasistencia.
			return (
				(o.status === "pending" || o.status === "accepted") &&
				o.scheduledFor! <= addDays(now, days)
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

export const formatDeposit = (o: Order) =>
	o.depositAmount <= 0
		? null
		: o.depositPaidAt
			? `Apartado $${o.depositAmount.toFixed(0)} recibido`
			: `Apartado $${o.depositAmount.toFixed(0)} pendiente${
					o.depositDueAt && o.status !== "cancelled"
						? ` · vence ${o.depositDueAt.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`
						: ""
				}`;
