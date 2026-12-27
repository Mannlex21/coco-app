import { useWindowDimensions } from "react-native";

/** Tablet: el lado corto de la pantalla mide al menos 600 dp (criterio de Android). */
export const useIsTablet = () => {
	const { width, height } = useWindowDimensions();
	return Math.min(width, height) >= 600;
};

/** Computadora o tablet en horizontal (ningún teléfono llega a ese ancho). En vertical, ni las tablets grandes. */
export const useIsWide = () => {
	const { width, height } = useWindowDimensions();
	return width >= 1024 && height >= 600 && width > height;
};

/** Monitor: desde aquí la barra de arriba lleva el texto junto a los iconos. */
export const ROOMY_WIDTH = 1440;

/** En pantalla ancha el contenido no pasa de este ancho; queda centrado. */
export const CONTENT_MAX_WIDTH = 1440;

/** Factor por el que se agrandan los textos en tablet. */
export const TABLET_FONT_SCALE = 1.25;
