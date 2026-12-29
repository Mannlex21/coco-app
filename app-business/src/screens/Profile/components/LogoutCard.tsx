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
import { useDeviceAccount } from "@/hooks/useDeviceAccount";

export const LogoutCard = () => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { setActiveBusiness, setUser } = useAppStore();
	const device = useDeviceAccount();

	const errorBg = colors.errorLight;
	const errorTextColor = colors.error;

	const handleLogout = () => {
		showDialog({
			title: device ? "Desvincular este aparato" : "Cerrar Sesión",
			message: device
				? "Saldrás del negocio. Para volver a entrar, tu jefe tendrá que darte un código nuevo."
				: "¿Estás seguro de que quieres salir de tu cuenta?",
			intent: "error",
			type: "options",
			onConfirm: () => {
				(async () => {
					try {
						await unregisterPushToken(supabase);
						if (device) {
							// La base cierra la cuenta al quedarse sin vínculo; aquí solo se borra la sesión del aparato.
							const userId = useAppStore.getState().user!.id;
							const { error: leave } = await supabase.from("business_staff").delete().eq("user_id", userId);
							if (leave) throw leave;
							await supabase.auth.signOut({ scope: "local" });
						} else {
							const { error } = await signOutKeepingBiometric(supabase);
							if (error) throw error;
						}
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
				title={device ? "Desvincular este aparato" : "Cerrar sesión"}
				titleColor={colors.error}
				leading={<Ionicons name="log-out-outline" size={22} color={colors.error} />}
				onPress={handleLogout}
				last
			/>
		</MenuCard>
	);
};
