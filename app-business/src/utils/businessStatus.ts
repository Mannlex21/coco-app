import type { BusinessStatus } from "@coco/shared/core/entities";

// Cómo se muestra el estado del negocio (el que decide la plataforma, no abierto/cerrado).
export const BUSINESS_STATUS_BADGE: Record<
	BusinessStatus,
	{
		label: string;
		icon: "shield-checkmark" | "time" | "pause-circle" | "alert-circle";
		color: string;
	}
> = {
	active: {
		label: "Negocio activo",
		icon: "shield-checkmark",
		color: "#4CAF50",
	},
	pending_approval: { label: "En revisión", icon: "time", color: "#F59E0B" },
	inactive: { label: "Desactivado", icon: "pause-circle", color: "#6B7280" },
	suspended: { label: "Suspendido", icon: "alert-circle", color: "#DC2626" },
};

// Un negocio desactivado o suspendido no puede abrir.
export const canOpenBusiness = (status: BusinessStatus) =>
	status !== "inactive" && status !== "suspended";
