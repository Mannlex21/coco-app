import { Linking, Platform, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation } from "@react-navigation/native";
import { useDialog } from "@coco/shared/providers";
import { SUPPORT_WHATSAPP } from "@coco/shared/config/support";
import { APP_VERSION_LABEL } from "@coco/shared/config/version";
import { readLastError } from "@coco/shared/utils/lastError";
import { Spacing } from "@coco/shared/config/theme";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";

export const AboutCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { showDialog } = useDialog();

	const openWhatsApp = async (message: string) => {
		if (!SUPPORT_WHATSAPP) {
			return showDialog({
				title: "Soporte no disponible",
				message: "Por ahora no hay un canal de soporte configurado.",
				intent: "error",
			});
		}
		const text = encodeURIComponent(message);
		try {
			await Linking.openURL(`https://wa.me/52${SUPPORT_WHATSAPP}?text=${text}`);
		} catch {
			showDialog({
				title: "No se pudo abrir WhatsApp",
				message: "Verifica que tengas WhatsApp instalado.",
				intent: "error",
			});
		}
	};

	/** El usuario ve el texto completo antes de enviarlo. */
	const reportProblem = () => {
		const lastError = readLastError();
		const system = Platform.OS === "web" ? "web" : `${Platform.OS} ${Platform.Version}`;
		void openWhatsApp(
			[
				"Hola, quiero reportar un problema.",
				"Qué pasó: ",
				"",
				`${Constants.expoConfig?.name ?? "Coco"} · ${APP_VERSION_LABEL} · ${system}`,
				...(lastError ? [`Último error: ${lastError}`] : []),
			].join("\n"),
		);
	};
	const icon = (name: any) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Acerca de Coco</MenuSectionTitle>
			<MenuCard>
				<MenuRow title="Ayuda y soporte" leading={icon("logo-whatsapp")} onPress={() => openWhatsApp("Hola, necesito ayuda con Coco.")} />
				<MenuRow title="Reportar un problema" leading={icon("bug")} onPress={reportProblem} />
				<MenuRow title="Términos y condiciones" leading={icon("document-text")} onPress={() => navigation.navigate("Legal", { kind: "terms" })} />
				<MenuRow title="Política de privacidad" leading={icon("shield-checkmark")} onPress={() => navigation.navigate("Legal", { kind: "privacy" })} last />
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({ wrap: { gap: Spacing.sm } });
