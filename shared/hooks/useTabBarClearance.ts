import { TAB_BAR_CONTENT_HEIGHT, useTabBarBottom } from "@coco/shared/components/FloatingTabBar";

/** Espacio extra bajo una lista para que el botón flotante de acción (FloatingButton) no tape el último elemento. */
export const FAB_CLEARANCE = 110;

/**
 * Relleno inferior de una pantalla con scroll dentro de las pestañas: la barra flotante va encima del contenido,
 * así que se calcula con la barra real (cápsula + barra del sistema) en vez de un número fijo.
 * En tablets la barra del sistema es más alta que en un teléfono y un valor fijo dejaba elementos tapados.
 */
export const useTabBarClearance = (extra = 34) => {
	return TAB_BAR_CONTENT_HEIGHT + useTabBarBottom() + extra;
};
