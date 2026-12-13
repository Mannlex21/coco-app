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
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

export const LogoutCard = () => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { setActiveBusiness, setUser } = useAppStore();

	const errorBg = colors.errorLight;
	const errorTextColor = colors.error;

	const handleLogout = () => {
		showDialog({
			title: "Cerrar Sesión",
			message: "¿Estás seguro de que quieres salir de tu cuenta?",
			intent: "error",
			type: "options",
			onConfirm: () => {
				(async () => {
					try {
						await unregisterPushToken(supabase);
						const { error } = await signOutKeepingBiometric(supabase);
						if (error) throw error;
						setActiveBusiness(null);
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
