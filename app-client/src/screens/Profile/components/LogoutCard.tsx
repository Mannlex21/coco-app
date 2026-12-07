import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import {
	FontSize,
	FontWeight,
	Spacing,
	BorderRadius,
} from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { isActiveOrder } from "@/utils/orderUi";
import { useClientStore } from "@/hooks/useClientStore";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";

export const LogoutCard = () => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const setUser = useAppStore((state) => state.setUser);

	const handleLogout = () => {
		// Regla del sistema: el cliente no cierra sesión con un pedido en curso.
		if (useOrderStore.getState().orders.some(isActiveOrder)) {
			return showDialog({
				title: "Tienes un pedido en curso",
				message: "Espera a que termine o se cancele antes de cerrar sesión.",
				intent: "warning",
			});
		}

		showDialog({
			title: "Cerrar Sesión",
			message: "¿Estás seguro de que quieres salir de tu cuenta?",
			intent: "error",
			type: "options",
			onConfirm: () => {
				(async () => {
					try {
						await unregisterPushToken(supabase);
						const { error } = await supabase.auth.signOut();
						if (error) throw error;
						// El carrito y los pedidos son de esta cuenta: no pasan a la siguiente sesión.
						useAppStore.getState().clearCart();
						useOrderStore.getState().clearOrders();
						useClientStore.getState().reset();
						setUser(null);
					} catch (error: any) {
						console.error("Error al cerrar sesión:", error.message);
						showDialog({
							title: "Error",
							message: "No se pudo cerrar sesión.",
							intent: "error",
						});
					}
				})();
			},
		});
	};

	return (
		<TouchableOpacity
			style={[
				styles.buttonRow,
				{
					backgroundColor: colors.errorLight,
					borderColor: colors.error,
					borderWidth: StyleSheet.hairlineWidth,
				},
			]}
			onPress={handleLogout}
			activeOpacity={0.7}
		>
			<View style={styles.iconContainer}>
				<Ionicons name="log-out-outline" size={22} color={colors.error} />
			</View>
			<Text style={[styles.buttonLabel, { color: colors.error }]}>
				Cerrar Sesión
			</Text>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	buttonRow: {
		flexDirection: "row",
		justifyContent: "center",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.md,
		borderRadius: BorderRadius.md,
	},
	iconContainer: { position: "absolute", left: Spacing.md },
	buttonLabel: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
