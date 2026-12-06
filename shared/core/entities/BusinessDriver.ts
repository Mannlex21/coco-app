export type BusinessDriverStatus = "pending" | "active";

// Horario del repartidor propio: días (0 = domingo) y franja; si end < start cruza la medianoche.
export interface DriverSchedule {
	days: number[];
	start: string; // "HH:MM"
	end: string; // "HH:MM"
}

// Vínculo entre un negocio y una cuenta de repartidor. "pending" = invitación
// enviada con el código del repartidor, a la espera de que la acepte.
export interface BusinessDriver {
	id: string;
	driverId: string;
	name: string;
	phone: string;
	status: BusinessDriverStatus;
	paused: boolean; // el dueño lo pausó sin borrarlo: no recibe asignaciones
	schedule: DriverSchedule | null; // null = sin horario fijo
	createdAt: Date;
}
