import React, { useEffect, useRef, useState } from "react";
import {
	Animated,
	Easing,
	KeyboardAvoidingView,
	Modal,
	Platform,
	Pressable,
	StyleSheet,
} from "react-native";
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

	return (
		<Modal
			visible={mounted}
			transparent
			animationType="none"
			onRequestClose={onRequestClose}
			statusBarTranslucent
		>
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
			<KeyboardAvoidingView
				style={[
					styles.container,
					variant === "sheet" ? styles.sheet : styles.center,
				]}
				// Android también necesita "padding": con edge-to-edge la ventana ya no se redimensiona sola.
				behavior="padding"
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
				</Animated.View>
			</KeyboardAvoidingView>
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
	sheet: { justifyContent: "flex-end" },
	centerContent: { width: "100%", alignItems: "center" },
	sheetContent: { width: "100%" },
});
