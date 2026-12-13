import { useAppStore } from "@coco/shared/hooks/useAppStore";
import type { CocoGlyphKey } from "@coco/shared/components/CocoSplash";

/** Símbolo de la app según el rol de la sesión; igual criterio que `useRoleColor` (negocio si no hay rol). */
export const useRoleGlyph = (): CocoGlyphKey => {
	const appRole = useAppStore((state) => state.appRole);
	const userRole = useAppStore((state) => state.user?.role);
	const role = appRole ?? userRole;
	return role === "driver" || role === "client" || role === "admin" ? role : "business";
};
