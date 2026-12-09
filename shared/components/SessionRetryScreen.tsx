import { useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "../hooks/useTheme";

/**
 * Pantalla para cuando hay sesión guardada pero no se pudo cargar la cuenta (sin red, tiempo agotado).
 * En vez del formulario de acceso, que confunde porque la sesión sigue ahí, ofrece reintentar.
 */
export const SessionRetryScreen = ({ color, onRetry }: { color: string; onRetry: () => Promise<void> | void }) => {
	const { colors } = useTheme();
	const [busy, setBusy] = useState(false);

	const retry = async () => {
		setBusy(true);
		try {
			await onRetry();
		} finally {
			setBusy(false);
		}
	};

	return (
		<View style={[styles.screen, { backgroundColor: colors.backgroundLight }]}>
			<Ionicons name="cloud-offline-outline" size={64} color={colors.textSecondaryLight} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>No pudimos cargar tu cuenta</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Revisa tu conexión e inténtalo de nuevo. Tu sesión sigue abierta.
			</Text>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: color }]}
				onPress={retry}
				disabled={busy}
				activeOpacity={0.85}
				accessibilityRole="button"
			>
				{busy ? (
					<ActivityIndicator color={colors.textOnPrimary} />
				) : (
					<Text style={[styles.buttonText, { color: colors.textOnPrimary }]}>Reintentar</Text>
				)}
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl, gap: Spacing.md },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: "center", marginTop: Spacing.md },
	text: { fontSize: FontSize.md, textAlign: "center" },
	button: {
		marginTop: Spacing.lg,
		minWidth: 180,
		height: 52,
		borderRadius: BorderRadius.lg,
		alignItems: "center",
		justifyContent: "center",
	},
	buttonText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
