import { MenuCard, MenuRow } from "@coco/shared/components/MenuKit";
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
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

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
						const { error } = await signOutKeepingBiometric(supabase);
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
		<MenuCard>
			<MenuRow
				title="Cerrar sesión"
				titleColor={colors.error}
				leading={<Ionicons name="log-out-outline" size={22} color={colors.error} />}
				onPress={handleLogout}
				last
			/>
		</MenuCard>
	);
};
