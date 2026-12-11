import { useWindowDimensions } from "react-native";
import { useIsTablet } from "./useIsTablet";

/** Ancho aproximado que se le da a cada tarjeta de una cuadrícula de productos en tablet. */
const TARGET_CARD_WIDTH = 190;
const MAX_COLUMNS = 6;

/** Columnas de una cuadrícula: `phone` en teléfono y, en tablet, las que quepan sin estirar las tarjetas. */
export const useGridColumns = (phone = 2) => {
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	if (!isTablet) return phone;
	return Math.max(phone, Math.min(MAX_COLUMNS, Math.floor(width / TARGET_CARD_WIDTH)));
};
