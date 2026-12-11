import { Linking, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation } from "@react-navigation/native";
import { useDialog } from "@coco/shared/providers";
import { SUPPORT_WHATSAPP } from "@coco/shared/config/support";
import { Spacing } from "@coco/shared/config/theme";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";

export const AboutCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { showDialog } = useDialog();

	const openSupport = async () => {
		if (!SUPPORT_WHATSAPP) {
			return showDialog({
				title: "Soporte no disponible",
				message: "Por ahora no hay un canal de soporte configurado.",
				intent: "error",
			});
		}
		const text = encodeURIComponent("Hola, necesito ayuda con Coco.");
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
	const icon = (name: any) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Acerca de Coco</MenuSectionTitle>
			<MenuCard>
				<MenuRow title="Ayuda y soporte" leading={icon("logo-whatsapp")} onPress={openSupport} />
				<MenuRow title="Términos y condiciones" leading={icon("document-text")} onPress={() => navigation.navigate("Legal", { kind: "terms" })} />
				<MenuRow title="Política de privacidad" leading={icon("shield-checkmark")} onPress={() => navigation.navigate("Legal", { kind: "privacy" })} last />
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({ wrap: { gap: Spacing.sm } });
