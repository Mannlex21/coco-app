import React, { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const SHOW_MS = 2400;
const MAX_WIDTH = 480;

interface ToastContextProps {
	/** Aviso breve que se quita solo; vive sobre las pantallas, así sobrevive a un `goBack()`. */
	showToast: (message: string) => void;
}

const ToastContext = createContext<ToastContextProps | undefined>(undefined);

export const ToastProvider = ({ children }: { children: ReactNode }) => {
	const { colors } = useTheme();
	const [message, setMessage] = useState<string | null>(null);
	const progress = useRef(new Animated.Value(0)).current;
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const showToast = useCallback(
		(text: string) => {
			if (timer.current) clearTimeout(timer.current);
			setMessage(text);
			Animated.timing(progress, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
			timer.current = setTimeout(() => {
				Animated.timing(progress, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => setMessage(null));
			}, SHOW_MS);
		},
		[progress],
	);

	useEffect(() => () => {
		if (timer.current) clearTimeout(timer.current);
	}, []);

	return (
		<ToastContext.Provider value={{ showToast }}>
			{children}
			{message !== null && (
				<View pointerEvents="none" style={styles.layer}>
					<Animated.View
						style={[
							styles.toast,
							{
								backgroundColor: colors.success,
								opacity: progress,
								transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
							},
						]}
					>
						<Ionicons name="checkmark-circle" size={20} color={colors.textOnPrimary} />
						<Text style={[styles.text, { color: colors.textOnPrimary }]}>{message}</Text>
					</Animated.View>
				</View>
			)}
		</ToastContext.Provider>
	);
};

export const useToast = () => {
	const context = useContext(ToastContext);
	if (!context) throw new Error("useToast debe ser usado dentro de un ToastProvider");
	return context;
};

const styles = StyleSheet.create({
	layer: { position: "absolute", top: Spacing.md, left: 0, right: 0, alignItems: "center", paddingHorizontal: Spacing.md, zIndex: 100 },
	toast: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		maxWidth: MAX_WIDTH,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm + 2,
		borderRadius: BorderRadius.md,
	},
	text: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
