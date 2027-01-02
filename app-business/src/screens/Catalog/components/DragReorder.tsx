// Ordenar arrastrando ≡ dentro de la misma lista, sin otra pantalla.
import { useRef, useState } from "react";
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { dragShift, dragTarget, moveItem } from "@coco/shared/core/reorder";
import { Spacing } from "@coco/shared/config/theme";

// En web el dedo sobre ≡ no debe desplazar la página.
const noScroll = (Platform.OS === "web" ? { touchAction: "none", cursor: "grab" } : null) as ViewStyle | null;

/** El ≡ de una fila: mientras se arrastra no suelta el gesto a la pantalla que se desplaza. */
export const DragHandle = ({ color, label, onMove, onEnd }: { color: string; label: string; onMove: (dx: number, dy: number) => void; onEnd: () => void }) => {
	// El PanResponder no se puede recrear a medio gesto: las funciones se leen de aquí.
	const latest = useRef({ onMove, onEnd });
	latest.current = { onMove, onEnd };
	const pan = useRef(
		PanResponder.create({
			onStartShouldSetPanResponder: () => true,
			onPanResponderTerminationRequest: () => false,
			onPanResponderGrant: () => latest.current.onMove(0, 0),
			onPanResponderMove: (_, g) => latest.current.onMove(g.dx, g.dy),
			onPanResponderRelease: () => latest.current.onEnd(),
			onPanResponderTerminate: () => latest.current.onEnd(),
		}),
	).current;
	return (
		<View {...pan.panHandlers} style={[styles.handle, noScroll]} accessibilityLabel={label}>
			<Ionicons name="reorder-three" size={24} color={color} />
		</View>
	);
};

type Drag = { from: number; dx: number; dy: number };

/**
 * Estado del arrastre sobre celdas iguales. `onReorder` recibe los ids en el orden nuevo al soltar.
 * shortcut: la pantalla no se desplaza sola al arrastrar; con listas más largas que la pantalla se mueve por tramos.
 */
export const useDragReorder = (ids: string[], columns: number, onReorder: (ids: string[]) => void) => {
	const sizes = useRef<{ width: number; height: number }[]>([]);
	const [drag, setDrag] = useState<Drag | null>(null);
	const current = useRef<Drag | null>(null);
	const size = (i: number) => sizes.current[i] ?? { width: 1, height: 1 };
	const target = (d: Drag) => dragTarget(d.from, d.dx, d.dy, size(d.from).width, size(d.from).height, columns, ids.length);

	return {
		dragging: drag?.from ?? null,
		onLayout: (i: number) => (e: LayoutChangeEvent) => {
			sizes.current[i] = e.nativeEvent.layout;
		},
		/** Estilo de la celda `i`: la arrastrada sigue al dedo y las demás le abren hueco. */
		offset: (i: number): ViewStyle => {
			if (!drag) return {};
			if (i === drag.from) return { zIndex: 1, transform: [{ translateX: columns > 1 ? drag.dx : 0 }, { translateY: drag.dy }] };
			const shift = dragShift(i, drag.from, target(drag), columns);
			const { width, height } = size(drag.from);
			return { transform: [{ translateX: shift.columns * width }, { translateY: shift.rows * height }] };
		},
		move: (from: number) => (dx: number, dy: number) => {
			current.current = { from, dx, dy };
			setDrag(current.current);
		},
		drop: () => {
			const d = current.current;
			current.current = null;
			setDrag(null);
			if (!d) return;
			const to = target(d);
			if (to !== d.from) onReorder(moveItem(ids, d.from, to));
		},
	};
};

const styles = StyleSheet.create({
	handle: { paddingVertical: Spacing.xs, paddingRight: Spacing.xs },
});
