import { useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, type KeyboardAvoidingViewProps } from "react-native";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

/**
 * Sube el contenido solo cuando de verdad hay un teclado en pantalla. Con teclado físico (tablet) Android avisa
 * igualmente que «se abrió el teclado» al enfocar un campo y la barra de abajo quedaba con un hueco.
 */
export const SoftKeyboardAvoidingView = (props: Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">) => {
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
