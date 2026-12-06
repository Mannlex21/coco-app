// Franja semanal: días (0 = domingo) y horas; si end < start cruza la medianoche.
// Se lee con la zona horaria del negocio. Lo usan los repartidores propios y las secciones.
export interface WeeklySchedule {
	days: number[];
	start: string; // "HH:MM"
	end: string; // "HH:MM"
}
