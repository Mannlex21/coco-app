import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardAvoidingViewProps } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { markKeyboardHandled } from "./KeyboardRoot";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

/**
 * Expo Go en Android ignora `softwareKeyboardLayoutMode: "pan"` de app.json y encoge la ventana por su cuenta: si además se
 * sube con padding, la barra sube dos veces y queda arriba de la pantalla. Allí no se hace nada (solo pasa en pruebas con Expo Go).
 */
const WINDOW_RESIZES = Platform.OS === "android" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Sube el contenido sobre el teclado para que la barra fija de abajo quede a la vista. Debe llenar su contenedor.
 *
 * `KeyboardAvoidingView` supone que su contenedor empieza en el borde de la pantalla, pero la app deja arriba el margen de
 * la barra de estado: se le dice cuánto es (medido en la ventana) y se descuenta el margen de abajo, que las barras ya
 * rellenan y el teclado cubre. Sin esto subía de menos justo ese margen y el botón quedaba a medias bajo el teclado.
 *
 * - Android: solo cuando de verdad hay un teclado en pantalla. Con teclado físico (tablet) Android avisa igualmente
 *   que «se abrió el teclado» al enfocar un campo y la barra de abajo quedaba con un hueco.
 * - iOS: siempre, desde que el teclado empieza a subir.
 */
export const SoftKeyboardAvoidingView = (props: Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">) => {
	const insets = useSafeAreaInsets();
	const ref = useRef<ComponentRef<typeof View>>(null);
	const [top, setTop] = useState(0);
	const [onScreen, setOnScreen] = useState(Platform.OS === "ios");

	// En iOS la raíz no debe subir también la pantalla: la barra de abajo subiría dos veces.
	useEffect(() => (Platform.OS === "ios" ? markKeyboardHandled() : undefined), []);

	useEffect(() => {
		if (Platform.OS === "ios") return;
		const show = Keyboard.addListener("keyboardDidShow", (e) => setOnScreen(e.endCoordinates.height > MIN_KEYBOARD_HEIGHT));
		const hide = Keyboard.addListener("keyboardDidHide", () => setOnScreen(false));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);

	return (
		<View ref={ref} style={{ flex: 1 }} onLayout={() => ref.current?.measureInWindow((_x, y) => setTop(y))}>
			<KeyboardAvoidingView {...props} behavior="padding" enabled={onScreen && !WINDOW_RESIZES} keyboardVerticalOffset={top - insets.bottom} />
		</View>
	);
};
