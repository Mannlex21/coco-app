import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";
import { AddressEditor } from "@coco/shared/screens/AddressFormScreen";
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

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
		await signOutKeepingBiometric(supabase);
		setUser(null);
	};

	const intro = (
		<View style={styles.intro}>
			<Text
				style={{
					color: colors.textSecondaryLight,
					fontSize: FontSize.md,
					textAlign: "justify",
				}}
			>
				Coco conecta clientes, negocios y repartidores del mismo
				municipio. Para continuar, agrega tu dirección con tu estado y
				municipio. Podrás agregar más o cambiarla en Perfil
			</Text>
		</View>
	);

	return (
		<View
			style={{
				flex: 1,
				backgroundColor: colors.backgroundLight,
				paddingTop: 0,
			}}
		>
			<View
				style={[
					styles.header,
					{ borderBottomColor: `${colors.borderLight}80` },
				]}
			>
				<Text
					style={[
						styles.title,
						{
							color: colors.textPrimaryLight,
							marginLeft: Spacing.xs,
						},
					]}
				>
					Registra tu dirección
				</Text>
				<TouchableOpacity
					onPress={logout}
					style={styles.logout}
					hitSlop={8}
					accessibilityRole="button"
					accessibilityLabel="Cerrar sesión"
				>
					<Ionicons
						name="log-out-outline"
						size={26}
						color={colors.error}
					/>
				</TouchableOpacity>
			</View>
			<AddressEditor intro={intro} onSaved={() => undefined} />
		</View>
	);
};

/**
 * Mientras useAddressGate aún no sabe si hay dirección (`pending`): se espera aquí en vez de abrir Inicio. Es el
 * loader de Coco (el mismo que lo rodea, sin cambio visible entre uno y otro), no un indicador genérico.
 */
export const AddressGatePending = () => <CocoLoader color={useRoleColor()} />;

const styles = StyleSheet.create({
	intro: { gap: Spacing.sm, marginBottom: Spacing.md },
	header: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.xs,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	title: { flex: 1, fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	logout: { paddingLeft: Spacing.xs },
});
