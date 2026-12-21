import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type KeyboardAvoidingViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { markKeyboardHandled } from "./KeyboardRoot";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

type Props = Omit<KeyboardAvoidingViewProps, "behavior" | "enabled">;

/**
 * Sube el contenido sobre el teclado para que la barra fija de abajo quede a la vista. Debe llenar su contenedor.
 *
 * - iOS: `KeyboardAvoidingView` siempre, desde que el teclado empieza a subir. Supone que su contenedor empieza en el borde
 *   de la pantalla, pero la app deja arriba el margen de la barra de estado: se le dice cuánto es (medido en la ventana) y se
 *   descuenta el margen de abajo, que las barras ya rellenan y el teclado cubre.
 * - Android: se MIDE cuánto tapa el teclado el borde inferior de este contenedor y se sube solo eso. Según el modo (app
 *   compilada con `pan`, Expo Go que encoge la ventana por su cuenta, tablet con teclado físico) la ventana ya cede parte o
 *   nada del teclado; con un relleno fijo la barra subía de más o quedaba medio tapada.
 */
export const SoftKeyboardAvoidingView = (props: Props) =>
	Platform.OS === "ios" ? <IosAvoiding {...props} /> : <AndroidAvoiding {...props} />;

const IosAvoiding = (props: Props) => {
	const insets = useSafeAreaInsets();
	const ref = useRef<ComponentRef<typeof View>>(null);
	const [top, setTop] = useState(0);

	// La raíz no debe subir también la pantalla: la barra de abajo subiría dos veces.
	useEffect(() => markKeyboardHandled(), []);

	return (
		<View ref={ref} style={{ flex: 1 }} onLayout={() => ref.current?.measureInWindow((_x, y) => setTop(y))}>
			<KeyboardAvoidingView {...props} behavior="padding" keyboardVerticalOffset={top - insets.bottom} />
		</View>
	);
};

const AndroidAvoiding = ({ style, children }: Props) => {
	const insets = useSafeAreaInsets();
	const ref = useRef<ComponentRef<typeof View>>(null);
	/** Dónde empieza el teclado en pantalla (null: no hay teclado en pantalla). */
	const keyboardTop = useRef<number | null>(null);
	const [lift, setLift] = useState(0);

	const measure = useCallback(() => {
		const top = keyboardTop.current;
		if (top === null) return setLift(0);
		ref.current?.measureInWindow((_x, y, _w, height) => {
			// Lo que el teclado tapa del borde de abajo, menos el margen que la barra ya reserva para la barra del sistema.
			setLift(Math.max(0, Math.round(y + height - top - insets.bottom)));
		});
	}, [insets.bottom]);

	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) => {
			keyboardTop.current = e.endCoordinates.height > MIN_KEYBOARD_HEIGHT ? e.endCoordinates.screenY : null;
			measure();
		});
		const hide = Keyboard.addListener("keyboardDidHide", () => {
			keyboardTop.current = null;
			setLift(0);
		});
		return () => {
			show.remove();
			hide.remove();
		};
	}, [measure]);

	// Si la ventana cambia de tamaño al salir el teclado (Expo Go) se vuelve a medir con el tamaño nuevo.
	return (
		<View ref={ref} style={{ flex: 1 }} onLayout={measure} collapsable={false}>
			<View style={[{ flex: 1 }, style, { paddingBottom: lift }]}>{children}</View>
		</View>
	);
};
