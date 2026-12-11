import React, { useEffect, useRef, useState } from "react";
import {
	Animated,
	Easing,
	Keyboard,
	Modal,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";

interface AnimatedModalProps {
	visible: boolean;
	onRequestClose: () => void;
	/** center: tarjeta al centro (aparece con fundido y un leve zoom). sheet: hoja inferior (sube con fundido). */
	variant?: "center" | "sheet";
	backdropOpacity?: number;
	/** Si es false, tocar el fondo no cierra. */
	dismissOnBackdrop?: boolean;
	children: React.ReactNode;
}

/** Una hoja de formulario no debe ocupar toda una tablet. */
const MAX_SHEET_WIDTH = 640;
const ENTER_MS = 200;
const EXIT_MS = 140;

/**
 * Modal con animación mínima de entrada y salida. Los hijos se montan al abrir y se
 * desmontan al terminar de cerrar, así su estado interno se reinicia en cada apertura.
 */
export const AnimatedModal = ({
	visible,
	onRequestClose,
	variant = "center",
	backdropOpacity = 0.45,
	dismissOnBackdrop = true,
	children,
}: AnimatedModalProps) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	// Alto del teclado abierto (0 si está cerrado): sube la hoja sin depender de KeyboardAvoidingView.
	const [keyboard, setKeyboard] = useState(0);
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboard(e.endCoordinates.height));
		const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	const [mounted, setMounted] = useState(visible);
	const progress = useRef(new Animated.Value(0)).current;

	useEffect(() => {
		if (visible) {
			setMounted(true);
			Animated.timing(progress, {
				toValue: 1,
				duration: ENTER_MS,
				easing: Easing.out(Easing.cubic),
				useNativeDriver: true,
			}).start();
		} else {
			Animated.timing(progress, {
				toValue: 0,
				duration: EXIT_MS,
				easing: Easing.in(Easing.cubic),
				useNativeDriver: true,
			}).start(({ finished }) => {
				if (finished) setMounted(false);
			});
		}
	}, [visible, progress]);

	const contentStyle =
		variant === "sheet"
			? {
					opacity: progress,
					transform: [
						{
							translateY: progress.interpolate({
								inputRange: [0, 1],
								outputRange: [90, 0],
							}),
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

	const body = (
		<>
			<Animated.View
				style={[
					StyleSheet.absoluteFill,
					{
						backgroundColor: colors.shadow,
						opacity: progress.interpolate({
							inputRange: [0, 1],
							outputRange: [0, backdropOpacity],
						}),
					},
				]}
			/>
			<View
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
				<Animated.View
					style={[
						variant === "sheet"
							? styles.sheetContent
							: styles.centerContent,
						contentStyle,
					]}
				>
					{children}
					{/* La hoja llega al borde de la pantalla: este relleno (mismo color) deja libre la barra del sistema. */}
					{variant === "sheet" && keyboard === 0 && (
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
			onRequestClose={onRequestClose}
			statusBarTranslucent
			navigationBarTranslucent
		>
			{body}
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
	centerContent: { width: "100%", alignItems: "center" },
	// Una hoja más alta que el espacio libre (p. ej. con el teclado abierto) se encoge hasta él;
	// la hoja que tenga un ScrollView dentro se desplaza en vez de salirse por arriba.
	sheetContent: { width: "100%", maxWidth: MAX_SHEET_WIDTH, flexShrink: 1 },
});
