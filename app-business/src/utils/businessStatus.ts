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

// Solo un negocio aprobado y activo puede abrir. Pendiente de aprobación, desactivado y suspendido no.
// La base lo garantiza también (trigger businesses_guard); esto evita el intento y explica el motivo.
export const canOpenBusiness = (status: BusinessStatus) => status === "active";

// Motivo por el que un negocio no puede abrir (para el diálogo).
export const cannotOpenReason = (status: BusinessStatus) => {
	if (status === "pending_approval")
		return "Tu negocio está en revisión. Podrás abrirlo cuando la plataforma lo apruebe.";
	if (status === "inactive")
		return "Tu negocio está desactivado. Reactívalo desde Perfil → Información del negocio.";
	return "Tu negocio está suspendido. Contacta a la plataforma.";
};
