import { Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { SUPPORT_WHATSAPP } from "@coco/shared/config/support";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

const whatsappUrl = (phone: string) => {
	const digits = phone.replace(/\D/g, "");
	const national = digits.length > 10 ? digits.slice(-10) : digits;
	return `https://wa.me/52${national}`;
};

/**
 * Acceso suspendido: la app queda bloqueada. Aplica tanto a la suspensión de toda la cuenta como a la de
 * este rol en particular (la base también impide actuar). Las demás apps de la cuenta pueden seguir activas.
 */
export const SuspendedScreen = () => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const supabase = useSupabaseContext();
	const setUser = useAppStore((state) => state.setUser);

	const logout = async () => {
		await unregisterPushToken(supabase).catch(() => null);
		await signOutKeepingBiometric(supabase);
		setUser(null);
	};

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<Ionicons name="lock-closed" size={64} color={colors.error} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Acceso suspendido</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Tu acceso a esta app está suspendido. Si tienes un pago pendiente o crees que es un error, escríbenos.
			</Text>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: accent }]}
				onPress={() => Linking.openURL(whatsappUrl(SUPPORT_WHATSAPP))}
			>
				<Text style={[styles.buttonText, { color: colors.textOnPrimary }]}>Contactar a soporte</Text>
			</TouchableOpacity>
			<TouchableOpacity onPress={logout} style={styles.link}>
				<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>Cerrar sesión</Text>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl, gap: Spacing.md },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	text: { textAlign: "center", fontSize: FontSize.md },
	button: { borderRadius: BorderRadius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl },
	buttonText: { fontWeight: FontWeight.bold, fontSize: FontSize.md },
	link: { padding: Spacing.md },
});
