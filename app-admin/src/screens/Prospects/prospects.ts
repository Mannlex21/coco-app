import { Colors } from "@coco/shared/config/theme";
import type { ProspectStatus } from "@/api/admin";

/** Estado → nombre y color (el mismo del pin y de la lista). */
export const STATUS: Record<ProspectStatus, { label: string; color: string }> = {
	pending: { label: "Por visitar", color: Colors.light.info },
	visited: { label: "Visitado", color: Colors.light.warning },
	accepted: { label: "Aceptó", color: Colors.light.success },
	declined: { label: "No quiso", color: Colors.light.error },
};

export const STATUSES = Object.keys(STATUS) as ProspectStatus[];
