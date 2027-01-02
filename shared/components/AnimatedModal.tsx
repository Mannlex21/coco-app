import React, { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	Animated,
	Easing,
	Keyboard,
	Modal,
	PanResponder,
	Pressable,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import { SafeAreaInsetsContext, SafeAreaProvider, type EdgeInsets } from "react-native-safe-area-context";
import { BorderRadius, SheetEdge, Spacing } from "../config/theme";
import { closingElsewhere, finishDismissing, forget, notify, startDismissing, track, waitForClosing, type Presence } from "./modalGate";
import { useTheme } from "../hooks/useTheme";

interface AnimatedModalProps {
	visible: boolean;
	onRequestClose: () => void;
	/** center: tarjeta al centro (aparece con fundido y un leve zoom). sheet: hoja inferior (desliza desde abajo). */
	variant?: "center" | "sheet";
	/** Si es false, ni tocar el fondo ni arrastrar la pestaña cierran. */
	dismissOnBackdrop?: boolean;
	/** Solo en `sheet`: contenido bajo la pestaña que también sirve para arrastrar (p. ej. el título). */
	handle?: React.ReactNode;
	children: React.ReactNode;
}

/** Dentro de una hoja: el aviso se dibuja aquí para salir desde detrás de ella, sin taparle nada (lo usa StickyFooter). */
export const AboveSheet = createContext<((node: React.ReactNode) => void) | null>(null);

/** Una hoja de formulario no debe ocupar toda una tablet. */
const MAX_SHEET_WIDTH = 640;
/** Diálogos y listas al centro: ningún teléfono llega a este ancho. */
const MAX_DIALOG_WIDTH = 480;
const ENTER_MS = 260;
const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const EXIT_MS = 220;

/**
 * Modal con animación mínima de entrada y salida. Los hijos se montan al abrir y se
 * desmontan al terminar de cerrar, así su estado interno se reinicia en cada apertura.
 */
export const AnimatedModal = ({
	visible,
	onRequestClose,
	variant = "center",
	dismissOnBackdrop = true,
	handle,
	children,
}: AnimatedModalProps) => {
	const { colors, isDark } = useTheme();
	// En oscuro un velo ligero casi no se nota sobre un fondo que ya es negro.
	const dim = isDark ? 0.65 : 0.45;
	// El modal usa ADJUST_RESIZE: según el dispositivo (teléfono, tablet, teclado flotante o físico) la ventana
	// ya se achicó sola o no. Por eso no se suma la altura del teclado a ciegas: se mide cuánto del contenedor
	// queda realmente bajo el teclado, y solo ese tramo se deja libre.
	const containerRef = useRef<React.ComponentRef<typeof View>>(null);
	const keyboardTop = useRef<number | null>(null);
	const [keyboard, setKeyboard] = useState(0);
	const [keyboardOpen, setKeyboardOpen] = useState(false);
	const measureOverlap = () => {
		const top = keyboardTop.current;
		if (top === null) return;
		containerRef.current?.measureInWindow((_x, y, _w, h) => setKeyboard(Math.max(0, Math.round(y + h - top))));
	};
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) => {
			keyboardTop.current = e.endCoordinates.screenY;
			setKeyboardOpen(true);
			measureOverlap();
		});
		const hide = Keyboard.addListener("keyboardDidHide", () => {
			keyboardTop.current = null;
			setKeyboardOpen(false);
			setKeyboard(0);
		});
		return () => {
			show.remove();
			hide.remove();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	const [mounted, setMounted] = useState(visible);
	const [above, setAbove] = useState<React.ReactNode>(null);
	const me = useRef(Symbol("AnimatedModal")).current;
	const presence = useRef<Presence>({ visible, mounted, dismissing: false }).current;
	// Antes de cualquier efecto: los demás modales ven si éste se está cerrando (ver modalGate).
	useLayoutEffect(() => {
		presence.visible = visible;
		presence.mounted = mounted;
		track(me, presence);
	});
	useEffect(() => () => forget(me), [me]);
	const dismissed = () => finishDismissing(presence);
	// Al cerrar, muchas pantallas ya vaciaron lo que se muestra: se conserva lo último visto para que baje completo.
	const shown = useRef(children);
	if (visible) shown.current = children;
	const progress = useRef(new Animated.Value(0)).current;

	const { height } = useWindowDimensions();
	const dragged = useRef(new Animated.Value(0)).current;
	const close = useRef<(() => void) | null>(null);
	useLayoutEffect(() => {
		close.current = dismissOnBackdrop ? onRequestClose : null;
	});
	const [pan] = useState(() => {
		const back = () => Animated.spring(dragged, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
		return PanResponder.create({
			onStartShouldSetPanResponder: () => true,
			onPanResponderMove: (_e, { dy }) => dragged.setValue(Math.max(0, dy)),
			// Se cierra si se bajó lo suficiente o con un tirón rápido; la salida parte de donde quedó.
			onPanResponderRelease: (_e, { dy, vy }) => ((dy > 80 || vy > 0.5) && close.current ? close.current() : back()),
			onPanResponderTerminate: back,
		});
	});

	// La entrada empieza cuando la ventana del modal ya se ve (`onShow`): antes se animaba sin estar en pantalla
	// y aparecía de golpe.
	const enter = () =>
		Animated.timing(progress, {
			toValue: 1,
			duration: ENTER_MS,
			easing: Easing.out(Easing.cubic),
			useNativeDriver: true,
		}).start();

	useEffect(() => {
		if (visible) {
			dragged.setValue(0);
			// Reabierto antes de terminar de cerrar: la ventana sigue ahí y `onShow` no se repite.
			if (mounted) return enter();
			if (!closingElsewhere(me)) return setMounted(true);
			return waitForClosing(() => {
				if (!closingElsewhere(me)) setMounted(true);
			});
		} else {
			Animated.timing(progress, {
				toValue: 0,
				duration: EXIT_MS,
				easing: Easing.in(Easing.cubic),
				useNativeDriver: true,
			}).start(({ finished }) => {
				if (!finished) return;
				setMounted(false);
				startDismissing(presence, () => {
					dismissed();
					notify();
				});
			});
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visible, progress]);

	const contentStyle =
		variant === "sheet"
			? {
					// Desliza desde fuera de la pantalla, sin fundido.
					transform: [
						{
							translateY: Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), dragged),
						},
					],
				}
			: {
					opacity: progress,
					transform: [
						{
							scale: progress.interpolate({
								inputRange: [0, 1],
								outputRange: [0.94, 1],
							}),
						},
					],
				};

	const body = (insets: EdgeInsets) => (
		<>
			<Animated.View
				style={[
					StyleSheet.absoluteFill,
					{
						backgroundColor: colors.shadow,
						opacity: progress.interpolate({
							inputRange: [0, 1],
							outputRange: [0, dim],
						}),
					},
				]}
			/>
			<View
				ref={containerRef}
				onLayout={measureOverlap}
				style={[
					styles.container,
					variant === "sheet" ? [styles.sheet, { paddingTop: insets.top }] : styles.center,
					{ paddingBottom: keyboard },
				]}
				pointerEvents="box-none"
			>
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={dismissOnBackdrop ? onRequestClose : undefined}
				/>
				{/* Antes que la hoja: así ella lo tapa mientras sube. Se mueve con ella. */}
				{variant === "sheet" && !!above && (
					<Animated.View style={[styles.above, contentStyle]} pointerEvents="box-none">
						{above}
					</Animated.View>
				)}
				<Animated.View
					style={[
						variant === "sheet"
							? [styles.sheetContent, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceLight }]
							: styles.centerContent,
						contentStyle,
					]}
				>
					{/* Toda hoja que se puede cerrar lleva pestaña: se arrastra hacia abajo. */}
					{variant === "sheet" && (dismissOnBackdrop || !!handle) && (
						<View {...pan.panHandlers} style={[styles.handle, !handle && styles.gripOnly]}>
							<View style={[styles.grip, { backgroundColor: colors.borderStrong }]} />
							{handle}
						</View>
					)}
					<AboveSheet.Provider value={variant === "sheet" ? setAbove : null}>{visible ? children : shown.current}</AboveSheet.Provider>
					{/* La hoja llega al borde de la pantalla: este relleno (mismo color) deja libre la barra del sistema. */}
					{variant === "sheet" && !keyboardOpen && (
						<View style={{ height: insets.bottom + 2, marginTop: -2, backgroundColor: colors.surfaceLight }} />
					)}
				</Animated.View>
			</View>
		</>
	);

	// navigationBarTranslucent: la hoja llega al borde inferior (sin franja bajo ella).
	return (
		<Modal
			visible={mounted}
			transparent
			animationType="none"
			onShow={enter}
			onRequestClose={onRequestClose}
			statusBarTranslucent
			navigationBarTranslucent
		>
			{/* El modal es otra ventana: según el Android sus márgenes (barra de navegación) difieren de los de la pantalla,
			así que se miden dentro de él con su propio proveedor. */}
			<SafeAreaProvider>
				<SafeAreaInsetsContext.Consumer>{(insets) => body(insets ?? ZERO_INSETS)}</SafeAreaInsetsContext.Consumer>
			</SafeAreaProvider>
		</Modal>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	center: {
		justifyContent: "center",
		alignItems: "center",
		padding: Spacing.xl,
	},
	sheet: { justifyContent: "flex-end", alignItems: "center" },
	above: { width: "100%", maxWidth: MAX_SHEET_WIDTH },
	handle: { borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.md },
	// Sin título, la pestaña tiene alto suficiente para el dedo y se mete un poco en el margen de la hoja.
	gripOnly: { paddingBottom: Spacing.md, marginBottom: -Spacing.sm },
	grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2 },
	centerContent: { width: "100%", maxWidth: MAX_DIALOG_WIDTH, alignItems: "center" },
	// Una hoja más alta que el espacio libre (p. ej. con el teclado abierto) se encoge hasta él;
	// la hoja que tenga un ScrollView dentro se desplaza en vez de salirse por arriba.
	sheetContent: { ...SheetEdge, width: "100%", maxWidth: MAX_SHEET_WIDTH, flexShrink: 1, overflow: "hidden" },
});
