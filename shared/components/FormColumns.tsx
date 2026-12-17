import { Children, isValidElement } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Spacing } from "../config/theme";
import { useIsTablet } from "../hooks/useIsTablet";

/** Marca dónde se parte el formulario en dos columnas. No pinta nada. */
export const ColumnBreak = () => null;

/** Ancho mínimo para dos columnas: una tablet de 8" en vertical (~600) quedaría apretada. */
const MIN_TWO_COLUMN_WIDTH = 720;

/**
 * Contenido de un formulario. En teléfono se apila como siempre; en tablet ancha, lo que va antes de
 * `<ColumnBreak />` queda en la columna izquierda y lo que va después en la derecha.
 */
export const FormColumns = ({ children, gap }: { children: React.ReactNode; /** Separación entre bloques de cada columna, si los hijos no traen la suya. */ gap?: number }) => {
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	const items = Children.toArray(children);
	const isBreak = (c: unknown) => isValidElement(c) && c.type === ColumnBreak;
	const at = items.findIndex(isBreak);
	const rest = items.filter((c) => !isBreak(c));
	if (!isTablet || width < MIN_TWO_COLUMN_WIDTH || at < 0) return <>{rest}</>;
	return (
		<View style={styles.row}>
			<View style={[styles.left, { gap }]}>{items.slice(0, at)}</View>
			<View style={[styles.right, { gap }]}>{items.slice(at + 1)}</View>
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.lg, alignItems: "flex-start" },
	left: { flex: 1 },
	right: { flex: 1 },
});
