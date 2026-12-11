import type { ProfileBadge } from "@coco/shared/components/profile/ProfileHeader";
import type { DriverApproval } from "@/hooks/useDriverApproval";

/** Insignia del encabezado del perfil según la revisión del administrador. */
export const DRIVER_APPROVAL_BADGE: Record<DriverApproval, ProfileBadge> = {
	approved: { label: "Aprobado", icon: "shield-checkmark", color: "success" },
	pending: { label: "En revisión", icon: "time", color: "warning" },
	rejected: { label: "Rechazado", icon: "close-circle", color: "error" },
};
