import type { BusinessStatus } from "@coco/shared/core/entities";

// El color es una clave de la paleta (ProfileBadge["color"]), no un valor suelto.
type BadgeColor = "success" | "warning" | "error" | "textSecondaryLight";

// Cómo se muestra el estado del negocio (el que decide la plataforma, no abierto/cerrado).
export const BUSINESS_STATUS_BADGE: Record<
	BusinessStatus,
	{
		label: string;
		icon: "shield-checkmark" | "time" | "pause-circle" | "alert-circle";
		color: BadgeColor;
	}
> = {
	active: {
		label: "Negocio activo",
		icon: "shield-checkmark",
		color: "success",
	},
	pending_approval: { label: "En revisión", icon: "time", color: "warning" },
	inactive: { label: "Desactivado", icon: "pause-circle", color: "textSecondaryLight" },
	suspended: { label: "Suspendido", icon: "alert-circle", color: "error" },
};

// Un negocio desactivado o suspendido no puede abrir.
export const canOpenBusiness = (status: BusinessStatus) =>
	status !== "inactive" && status !== "suspended";
