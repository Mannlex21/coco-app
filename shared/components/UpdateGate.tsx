import type { ReactNode } from "react";
import { Linking, Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import * as Application from "expo-application";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { APP_BUILD } from "@coco/shared/config/version";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";

const STORE_URL =
	Platform.OS === "android"
		? `https://play.google.com/store/apps/details?id=${Application.applicationId}`
		: "https://coco.mannlex21.dev/store";

/**
 * Pide actualizar si la compilación instalada es menor a la mínima que fijó el administrador (Ajustes; 0 = ninguna).
 * Va con sesión iniciada: los ajustes solo se leen así. Si no se pueden consultar, la app sigue normal.
 */
export const UpdateGate = ({ app, color, children }: { app: "client" | "business" | "driver"; color: string; children: ReactNode }) => {
	const { colors } = useTheme();
	const key = `min_build_${Platform.OS}_${app}`;
	const minimum = usePlatformSettings(key)?.[key] ?? 0;
	if (APP_BUILD === 0 || APP_BUILD >= minimum) return <>{children}</>;

	return (
		<View style={[styles.screen, { backgroundColor: colors.backgroundLight }]}>
			<Ionicons name="cloud-download-outline" size={64} color={colors.textSecondaryLight} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Actualiza la app</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Esta versión ya no funciona. Instala la nueva para seguir usando Coco.
			</Text>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: color }]}
				onPress={() => Linking.openURL(STORE_URL).catch((e) => console.warn("No se pudo abrir la tienda:", e))}
				activeOpacity={0.85}
				accessibilityRole="button"
			>
				<Text style={[styles.buttonText, { color: colors.textOnPrimary }]}>Actualizar</Text>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl, gap: Spacing.md },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: "center", marginTop: Spacing.md },
	text: { fontSize: FontSize.md, textAlign: "center" },
	button: { marginTop: Spacing.lg, minWidth: 180, height: 52, borderRadius: BorderRadius.lg, alignItems: "center", justifyContent: "center" },
	buttonText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
