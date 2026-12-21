import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

/** Alto del teclado en pantalla, o 0 si no hay. Para barras fijas que no están dentro de un `SoftKeyboardAvoidingView`. */
export const useKeyboardHeight = () => {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const ios = Platform.OS === "ios";
		const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) =>
			setHeight(e.endCoordinates.height > MIN_KEYBOARD_HEIGHT ? e.endCoordinates.height : 0),
		);
		const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	return height;
};
