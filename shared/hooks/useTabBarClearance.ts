import { TAB_BAR_CONTENT_HEIGHT, useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";

/** Espacio extra bajo una lista para que el botón flotante de acción (FloatingButton) no tape el último elemento. */
export const FAB_CLEARANCE = 110;

/**
 * Relleno inferior de una pantalla con scroll dentro de las pestañas: la barra flotante va encima del contenido,
 * así que se calcula con la barra real (cápsula + barra del sistema) en vez de un número fijo.
 * En tablets la barra del sistema es más alta que en un teléfono y un valor fijo dejaba elementos tapados.
 */
export const useTabBarClearance = (extra = 12) => {
	const bottom = useTabBarBottom();
	// En pantalla ancha las pestañas van arriba (TopBar): abajo no hay nada que librar.
	return (useIsWide() ? 0 : TAB_BAR_CONTENT_HEIGHT + bottom) + extra;
};
