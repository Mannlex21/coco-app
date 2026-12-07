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
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { useDriverActions } from "@/hooks/useDriverActions";
import { isActive, useDriverStore } from "@/hooks/useDriverStore";

export const LogoutCard = () => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const setUser = useAppStore((state) => state.setUser);
	const { setOnline } = useDriverActions();

	const handleLogout = () => {
		// Regla del sistema: no se cierra sesión con una entrega en curso.
		if (useDriverStore.getState().orders.some(isActive)) {
			return showDialog({
				title: "Tienes una entrega en curso",
				message:
					"Termina o suelta tus pedidos antes de cerrar sesión.",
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
						// Sin sesión no se puede aceptar nada: se deja de ofrecerle pedidos.
						await setOnline(false).catch(() => null);
						await unregisterPushToken(supabase);
						const { error } = await supabase.auth.signOut();
						if (error) throw error;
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
		<View style={styles.sectionContainer}>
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
		</View>
	);
};

const styles = StyleSheet.create({
	sectionContainer: { width: "100%" },
	buttonRow: {
		flexDirection: "row",
		justifyContent: "center",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.md,
		borderRadius: BorderRadius.md,
		position: "relative",
	},
	iconContainer: {
		position: "absolute",
		left: Spacing.md,
		justifyContent: "center",
		alignItems: "center",
	},
	buttonLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		textAlign: "center",
	},
});
