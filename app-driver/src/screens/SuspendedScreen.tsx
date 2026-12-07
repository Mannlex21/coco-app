import {
	View,
	StyleSheet,
	TouchableOpacity,
	Linking,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { whatsappUrl } from "@/utils/geo";
import { SUPPORT_WHATSAPP } from "@coco/shared/config/support";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

/** Cuenta suspendida: la app queda bloqueada (la base también impide conectarse y tomar pedidos). */
export const SuspendedScreen = () => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const setUser = useAppStore((state) => state.setUser);

	const logout = async () => {
		await unregisterPushToken(supabase).catch(() => null);
		await supabase.auth.signOut();
		setUser(null);
	};

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<Ionicons name="lock-closed" size={64} color={colors.error} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				Cuenta suspendida
			</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Tu cuenta de repartidor está suspendida y no puedes recibir pedidos. Si tienes un
				pago pendiente o crees que es un error, escríbenos.
			</Text>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: colors.driverBg }]}
				onPress={() => Linking.openURL(whatsappUrl(SUPPORT_WHATSAPP))}
			>
				<Text style={[styles.buttonText, { color: colors.textOnPrimary }]}>Contactar a soporte</Text>
			</TouchableOpacity>
			<TouchableOpacity onPress={logout} style={styles.link}>
				<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>
					Cerrar sesión
				</Text>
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
