import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, useWindowDimensions, View, type KeyboardAvoidingViewProps } from "react-native";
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
	const { height: windowHeight } = useWindowDimensions();
	/** Alto de la ventana sin teclado: si con teclado baja, la ventana se encogió y ya cedió esa parte. */
	const baseHeight = useRef(windowHeight);
	/** Dónde empieza el teclado en pantalla (null: no hay teclado en pantalla). */
	const [keyboardTop, setKeyboardTop] = useState<number | null>(null);

	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) =>
			setKeyboardTop(e.endCoordinates.height > MIN_KEYBOARD_HEIGHT ? e.endCoordinates.screenY : null),
		);
		const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardTop(null));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);

	if (keyboardTop === null) baseHeight.current = windowHeight;
	// `windowHeight` no cuenta las barras del sistema, así que no sirve de borde de abajo: se usa el alto real de la pantalla.
	// El teclado tapa de ahí hasta su borde de arriba; se resta lo que la ventana ya se encogió y el margen que la barra reserva.
	const shrunk = Math.max(0, baseHeight.current - windowHeight);
	const screenHeight = Dimensions.get("screen").height;
	const lift = keyboardTop === null ? 0 : Math.max(0, Math.round(screenHeight - keyboardTop - shrunk - insets.bottom));

	return (
		<View style={{ flex: 1 }}>
			<View style={[{ flex: 1 }, style, { paddingBottom: lift }]}>{children}</View>
		</View>
	);
};
