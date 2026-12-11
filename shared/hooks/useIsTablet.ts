import { useWindowDimensions } from "react-native";

/** Tablet: el lado corto de la pantalla mide al menos 600 dp (criterio de Android). */
export const useIsTablet = () => {
	const { width, height } = useWindowDimensions();
	return Math.min(width, height) >= 600;
};

/** Factor por el que se agrandan los textos en tablet. */
export const TABLET_FONT_SCALE = 1.25;
