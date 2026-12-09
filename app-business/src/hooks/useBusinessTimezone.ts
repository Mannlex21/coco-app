import { useAppStore } from "@coco/shared/hooks/useAppStore";

/** Zona horaria del negocio activo: toda hora que ve el dueño se muestra en ella, no en la del teléfono. */
export const useBusinessTimezone = () =>
	useAppStore((state) => state.activeBusiness?.timezone) ?? "America/Mexico_City";
