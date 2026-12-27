import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Dimensions, Keyboard, Platform, useWindowDimensions, View, type ViewProps } from "react-native";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { markKeyboardHandled } from "./KeyboardRoot";

/** Menos que esto no es un teclado en pantalla (con teclado físico solo sale, si acaso, una barrita). */
const MIN_KEYBOARD_HEIGHT = 120;

type Props = Pick<ViewProps, "style" | "children">;

/**
 * Sube el contenido sobre el teclado para que la barra fija de abajo quede a la vista. Debe llenar su contenedor.
 *
 * - iOS: al salir el teclado se MIDE cuánto tapa este contenedor y se sube solo eso (descontando el margen de abajo, que las
 *   barras ya rellenan y el teclado cubre).
 * - Android: se sube lo que tapa el teclado, menos lo que la ventana ya se haya encogido (la app va en `resize`, sin
 *   `pan`; según el teléfono o Expo Go la ventana cede una parte o nada).
 */
export const SoftKeyboardAvoidingView = (props: Props) =>
	Platform.OS === "ios" ? <IosAvoiding {...props} /> : <AndroidAvoiding {...props} />;

const IosAvoiding = ({ style, children }: Props) => {
	const insets = useSafeAreaInsets();
	const ref = useRef<ComponentRef<typeof View>>(null);
	const [lift, setLift] = useState(0);

	// La raíz no debe subir también la pantalla: la barra de abajo subiría dos veces.
	useEffect(() => markKeyboardHandled(), []);

	useEffect(() => {
		// Se mide al salir el teclado: al montar, una pantalla que entra desde abajo aún no está en su sitio.
		const change = Keyboard.addListener("keyboardWillChangeFrame", (e) =>
			ref.current?.measureInWindow((_x, y, _w, height) => {
				Keyboard.scheduleLayoutAnimation(e);
				// Se descuenta el margen de abajo, que las barras ya rellenan y el teclado cubre.
				setLift(Math.max(0, Math.round(y + height - e.endCoordinates.screenY - insets.bottom)));
			}),
		);
		const hide = Keyboard.addListener("keyboardWillHide", (e) => {
			Keyboard.scheduleLayoutAnimation(e);
			setLift(0);
		});
		return () => {
			change.remove();
			hide.remove();
		};
	}, [insets.bottom]);

	return (
		<View ref={ref} collapsable={false} style={{ flex: 1, paddingBottom: lift }}>
			<View style={[{ flex: 1 }, style]}>{children}</View>
		</View>
	);
};

const AndroidAvoiding = ({ style, children }: Props) => {
	const insets = useWindowInsets();
	const { height: windowHeight } = useWindowDimensions();
	/** Alto de la ventana sin teclado: si con teclado baja, la ventana se encogió y ya cedió esa parte. */
	const baseHeight = useRef(windowHeight);
	// La raíz no debe subir también la pantalla: la barra de abajo subiría dos veces.
	useEffect(() => markKeyboardHandled(), []);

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
