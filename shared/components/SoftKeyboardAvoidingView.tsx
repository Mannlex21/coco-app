import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardAvoidingViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

/**
 * Sube el contenido sobre el teclado para que la barra fija de abajo quede a la vista. Debe llenar su contenedor.
 *
 * - Android: solo cuando de verdad hay un teclado en pantalla. Con teclado físico (tablet) Android avisa igualmente
 *   que «se abrió el teclado» al enfocar un campo y la barra de abajo quedaba con un hueco.
 * - iOS: siempre, desde que el teclado empieza a subir. `KeyboardAvoidingView` supone que su contenedor empieza en el
 *   borde de la pantalla, pero la app deja arriba el margen de la barra de estado: se le dice cuánto es (medido en la
 *   ventana) y se descuenta el margen de abajo, que las barras ya rellenan y el teclado cubre.
 */
export const SoftKeyboardAvoidingView = (props: Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">) => {
	if (Platform.OS === "ios") return <IosAvoider {...props} />;
	return <AndroidAvoider {...props} />;
};

const AndroidAvoider = (props: Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">) => {
	const [onScreen, setOnScreen] = useState(false);

	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) => setOnScreen(e.endCoordinates.height > MIN_KEYBOARD_HEIGHT));
		const hide = Keyboard.addListener("keyboardDidHide", () => setOnScreen(false));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);

	return <KeyboardAvoidingView {...props} behavior="padding" enabled={onScreen} />;
};

const IosAvoider = (props: Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">) => {
	const insets = useSafeAreaInsets();
	const ref = useRef<ComponentRef<typeof View>>(null);
	const [top, setTop] = useState(0);
	return (
		<View ref={ref} style={{ flex: 1 }} onLayout={() => ref.current?.measureInWindow((_x, y) => setTop(y))}>
			<KeyboardAvoidingView {...props} behavior="padding" keyboardVerticalOffset={top - insets.bottom} />
		</View>
	);
};
