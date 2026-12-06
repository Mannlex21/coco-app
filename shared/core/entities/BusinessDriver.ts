export type BusinessDriverStatus = "pending" | "active";

// Vínculo entre un negocio y una cuenta de repartidor. "pending" = invitación
// enviada con el código del repartidor, a la espera de que la acepte.
export interface BusinessDriver {
	id: string;
	driverId: string;
	name: string;
	phone: string;
	status: BusinessDriverStatus;
	createdAt: Date;
}
