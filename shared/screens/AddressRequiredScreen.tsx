import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";
import { AddressEditor } from "@coco/shared/screens/AddressFormScreen";

/**
 * Dirección obligatoria: cliente, repartidor y dueño de negocio sin una dirección con estado y municipio ven esta
 * pantalla tras iniciar sesión (correo, Google o cuenta existente). Al guardar la dirección la app sigue sola
 * (useAddressGate deja de marcarla como faltante). Empleados y admin no la ven.
 */
export const AddressRequiredScreen = () => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const setUser = useAppStore((state) => state.setUser);

	const logout = async () => {
		await unregisterPushToken(supabase).catch(() => null);
		await supabase.auth.signOut();
		setUser(null);
	};

	const intro = (
		<View style={styles.intro}>
			<Ionicons name="location" size={40} color={accent} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Registra tu dirección</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.md }}>
				Coco conecta clientes, negocios y repartidores del mismo municipio. Para continuar, agrega tu dirección
				con tu estado y municipio. Podrás agregar más o cambiarla en Perfil → Direcciones.
			</Text>
		</View>
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight, paddingTop: insets.top }}>
			<AddressEditor intro={intro} onSaved={() => undefined} />
			<TouchableOpacity onPress={logout} style={[styles.logout, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
				<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>Cerrar sesión</Text>
			</TouchableOpacity>
		</View>
	);
};

/** Mientras useAddressGate aún no sabe si hay dirección (`pending`): se espera aquí en vez de abrir Inicio. */
export const AddressGatePending = () => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	return (
		<View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.backgroundLight }}>
			<ActivityIndicator color={accent} />
		</View>
	);
};

const styles = StyleSheet.create({
	intro: { gap: Spacing.sm, marginBottom: Spacing.md },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	logout: { alignItems: "center", paddingTop: Spacing.xs },
});
