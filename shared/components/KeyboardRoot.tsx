import { createContext, useCallback, useContext, useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { Animated, Easing, Keyboard, Platform, StyleSheet, TextInput, View } from "react-native";

/** Aire entre el campo y el teclado. */
const MARGIN = 16;

/** Cómo mostrar el campo recién enfocado. Lo provee la raíz y, dentro de un formulario, su `FormScrollView`. */
export const RevealInputContext = createContext<() => void>(() => {});

/** Pantallas montadas dentro de `SoftKeyboardAvoidingView`: esas ya suben su barra de abajo sobre el teclado por su cuenta. */
let handledScreens = 0;

/**
 * Una pantalla con barra fija abajo avisa que ella sola maneja el teclado (devuelve cómo avisar que ya no). Si además la raíz
 * subiera toda la pantalla, la barra subiría dos veces y quedaría lejos del teclado.
 */
export const markKeyboardHandled = () => {
	handledScreens += 1;
	return () => {
		handledScreens -= 1;
	};
};

/** Pide subir la pantalla si el campo enfocado quedó bajo el teclado (lo llama cada campo al enfocarse). */
export const useRevealFocusedInput = () => useContext(RevealInputContext);

/**
 * Raíz de la app: sube toda la pantalla lo justo para que el campo enfocado quede sobre el teclado, en las pantallas que no
 * usan `SoftKeyboardAvoidingView` (acceso, registro…). Ni iOS ni Android (en `resize` de borde a borde) mueven nada solos.
 * Va una vez, alrededor de la navegación.
 */
export const KeyboardRoot = ({ children }: { children: ReactNode }) => {
	const outer = useRef<ComponentRef<typeof View>>(null);
	const inner = useRef<ComponentRef<typeof View>>(null);
	const pan = useRef(new Animated.Value(0)).current;
	/** Teclado en pantalla: dónde empieza (coordenadas de la ventana) y cuánto tapa abajo. */
	const keyboard = useRef<{ top: number; covers: number } | null>(null);

	const moveTo = useCallback(
		(distance: number, duration = 220) =>
			Animated.timing(pan, { toValue: -distance, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(),
		[pan],
	);

	const reveal = useCallback(() => {
		const shown = keyboard.current;
		// Sin teclado en pantalla no hay nada que subir. En web nunca lo hay, y ahí `currentlyFocusedInput` no existe.
		if (!shown || handledScreens > 0) return;
		const input = TextInput.State.currentlyFocusedInput();
		const content = inner.current;
		if (!input || !content) return;
		// El campo se mide dentro del contenido (no cambia al subirlo) y la pantalla de partida con `outer` (tampoco se mueve).
		input.measureLayout(
			content,
			(_x, y, _width, height) =>
				outer.current?.measure((_ox, _oy, _w, _h, _px, top) => {
					const need = y + height + top + MARGIN - shown.top;
					// Sin pasar de lo que tapa el teclado (se vería el fondo) ni sacar el campo por arriba.
					moveTo(Math.max(0, Math.min(need, shown.covers, y)));
				}),
			// Un campo de otra ventana (hojas y diálogos suben solos): no se mueve nada.
			() => {},
		);
	}, [moveTo]);

	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", ({ endCoordinates: { screenY, height } }) => {
			keyboard.current = { top: screenY, covers: height };
			reveal();
		});
		const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", (e) => {
			keyboard.current = null;
			moveTo(0, e?.duration || 220);
		});
		return () => {
			show.remove();
			hide.remove();
		};
	}, [moveTo, reveal]);

	return (
		<RevealInputContext.Provider value={reveal}>
			<View ref={outer} style={styles.fill}>
				<Animated.View ref={inner} collapsable={false} style={[styles.fill, { transform: [{ translateY: pan }] }]}>
					{children}
				</Animated.View>
			</View>
		</RevealInputContext.Provider>
	);
};

const styles = StyleSheet.create({
	fill: { flex: 1, overflow: "hidden" },
});
