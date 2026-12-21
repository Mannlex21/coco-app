import { FormSection } from "./FormHeadings";
import { Children, isValidElement } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Spacing } from "../config/theme";
import { useIsTablet } from "../hooks/useIsTablet";
import { splitWeights } from "../utils/splitColumns";

/** Marca dónde se parte el formulario en dos columnas. No pinta nada. */
export const ColumnBreak = () => null;

/**
 * Bloque de un formulario con su peso aproximado (1 ≈ 100 px de alto). Sin `<ColumnBreak />`, en tablet el
 * formulario reparte sus bloques en dos columnas contiguas para que queden parejas; en teléfono no cambia nada.
 */
export const FormBlock = ({ title, subtitle, children }: {
	weight?: number;
	/** Fuerza la columna en tablet (p. ej. una lista que crece va a la derecha); sin ella se reparte por peso. */
	side?: "left" | "right";
	/** Título de la sección (`FormSection`); sin él el bloque no dibuja encabezado. */
	title?: string;
	subtitle?: string;
	children: React.ReactNode;
}) => (title ? <FormSection title={title} subtitle={subtitle}>{children}</FormSection> : <>{children}</>);

/** Ancho mínimo para dos columnas: una tablet de 8" en vertical (~600) quedaría apretada. */
const MIN_TWO_COLUMN_WIDTH = 720;

/**
 * Contenido de un formulario. En teléfono se apila como siempre; en tablet ancha, lo que va antes de
 * `<ColumnBreak />` queda en la columna izquierda y lo que va después en la derecha. Si no hay corte pero sí
 * bloques con peso (`<FormBlock weight>`), el corte se calcula solo.
 */
export const FormColumns = ({ children, gap }: { children: React.ReactNode; /** Separación entre bloques de cada columna, si los hijos no traen la suya. */ gap?: number }) => {
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	const items = Children.toArray(children);
	const isBreak = (c: unknown) => isValidElement(c) && c.type === ColumnBreak;
	const isBlock = (c: unknown) => isValidElement(c) && c.type === FormBlock;
	const rest = items.filter((c) => !isBreak(c));
	if (!isTablet || width < MIN_TWO_COLUMN_WIDTH) return <>{rest}</>;

	const propsOf = (c: unknown) => (c as { props: { weight?: number; side?: "left" | "right" } }).props;
	// Con columnas pedidas (`side`) se respetan; si no, un corte explícito o el que sale de los pesos.
	if (items.some((c) => isBlock(c) && propsOf(c).side)) {
		return (
			<View style={styles.row}>
				<View style={[styles.left, { gap }]}>{rest.filter((c) => !(isBlock(c) && propsOf(c).side === "right"))}</View>
				<View style={[styles.right, { gap }]}>{rest.filter((c) => isBlock(c) && propsOf(c).side === "right")}</View>
			</View>
		);
	}
	let at = items.findIndex(isBreak);
	if (at < 0 && items.some(isBlock)) {
		at = splitWeights(items.map((c) => (isBlock(c) ? (propsOf(c).weight ?? 1) : 1)), 2)[0];
	}
	if (at < 0 || at >= items.length) return <>{rest}</>;
	return (
		<View style={styles.row}>
			<View style={[styles.left, { gap }]}>{items.slice(0, at).filter((c) => !isBreak(c))}</View>
			<View style={[styles.right, { gap }]}>{items.slice(at).filter((c) => !isBreak(c))}</View>
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.lg, alignItems: "flex-start" },
	left: { flex: 1 },
	right: { flex: 1 },
});
