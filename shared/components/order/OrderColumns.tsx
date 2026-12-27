import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Spacing } from "@coco/shared/config/theme";

/** Desde este ancho el detalle del pedido va en dos columnas. */
const TWO_COLUMNS = 700;

/**
 * Detalle del pedido: en tablet, el recorrido y el mapa a la izquierda y los productos y el pago a la derecha;
 * en teléfono, una columna (primero la izquierda, luego la derecha).
 */
export const OrderColumns = ({ left, right, footer }: {
	left: React.ReactNode;
	right: React.ReactNode;
	/** Acciones que en pantalla ancha van al final de la columna derecha. */
	footer?: React.ReactNode;
}) => {
	const wide = useWindowDimensions().width >= TWO_COLUMNS;
	if (!wide) {
		return (
			<View style={styles.column}>
				{left}
				{right}
				{footer}
			</View>
		);
	}
	return (
		<View style={styles.wide}>
			<View style={[styles.column, styles.half]}>{left}</View>
			<View style={[styles.column, styles.half]}>
				{right}
				{footer}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	column: { gap: Spacing.lg },
	wide: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.lg },
	half: { flex: 1 },
});
