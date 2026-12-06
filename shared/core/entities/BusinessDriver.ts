export type BusinessDriverStatus = "pending" | "active";

import type { WeeklySchedule } from "@coco/shared/core/entities/WeeklySchedule";

// Vínculo entre un negocio y una cuenta de repartidor. "pending" = invitación
// enviada con el código del repartidor, a la espera de que la acepte.
export interface BusinessDriver {
	id: string;
	driverId: string;
	name: string;
	phone: string;
	status: BusinessDriverStatus;
	paused: boolean; // el dueño lo pausó sin borrarlo: no recibe asignaciones
	schedule: WeeklySchedule | null; // null = sin horario fijo
	maxActiveOrders: number; // pedidos en curso a la vez que se le pueden asignar en automático
	createdAt: Date;
}
