import {
	View,
	StyleSheet,
	TouchableOpacity,
	Linking,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation } from "@react-navigation/native";
import { useDialog } from "@coco/shared/providers";
import { SUPPORT_WHATSAPP } from "@coco/shared/config/support";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { APP_VERSION_LABEL } from "@coco/shared/config/version";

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
			await Linking.openURL(
				`https://wa.me/52${SUPPORT_WHATSAPP}?text=${text}`,
			);
		} catch {
			showDialog({
				title: "No se pudo abrir WhatsApp",
				message: "Verifica que tengas WhatsApp instalado.",
				intent: "error",
			});
		}
	};

	// Mapeo semántico directo
	const separatorColor = colors.borderLight;
	const textColor = colors.textPrimaryLight;
	const iconColor = colors.textSecondaryLight;
	const subTextColor = colors.textSecondaryLight;

	return (
		<View style={styles.sectionContainer}>
			{/* Título de la sección plano */}
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>
				Acerca de Coco
			</Text>

			{/* Ayuda y Soporte (WhatsApp) */}
			<TouchableOpacity
				style={[
					styles.optionRow,
					{ borderBottomColor: separatorColor },
				]}
				onPress={openSupport}
				activeOpacity={0.6}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name="logo-whatsapp"
						size={22}
						color={iconColor}
					/>
					<Text style={[styles.optionLabel, { color: textColor }]}>
						Ayuda y Soporte
					</Text>
				</View>
				<Ionicons
					name="chevron-forward"
					size={20}
					color={subTextColor}
				/>
			</TouchableOpacity>

			{/* Términos y Condiciones */}
			<TouchableOpacity
				style={[
					styles.optionRow,
					{ borderBottomColor: separatorColor },
				]}
				onPress={() => navigation.navigate("Legal", { kind: "terms" })}
				activeOpacity={0.6}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name="document-text"
						size={22}
						color={iconColor}
					/>
					<Text style={[styles.optionLabel, { color: textColor }]}>
						Términos y Condiciones
					</Text>
				</View>
				<Ionicons
					name="chevron-forward"
					size={20}
					color={subTextColor}
				/>
			</TouchableOpacity>

			{/* Política de Privacidad */}
			<TouchableOpacity
				style={[styles.optionRow, { borderBottomWidth: 0 }]}
				onPress={() =>
					navigation.navigate("Legal", { kind: "privacy" })
				}
				activeOpacity={0.6}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name="shield-checkmark"
						size={22}
						color={iconColor}
					/>
					<Text style={[styles.optionLabel, { color: textColor }]}>
						Política de Privacidad
					</Text>
				</View>
				<Ionicons
					name="chevron-forward"
					size={20}
					color={subTextColor}
				/>
			</TouchableOpacity>

			<Text style={[styles.version, { color: subTextColor }]}>{APP_VERSION_LABEL}</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	version: { textAlign: "center", fontSize: FontSize.xs, marginTop: Spacing.md },
	sectionContainer: {
		width: "100%",
		paddingVertical: Spacing.sm,
	},
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.sm,
		paddingLeft: Spacing.xs, // Alineado con el contenido de las filas
	},
	optionRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.xs, // Alineación al ras de la pantalla
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	optionLeft: {
		flexDirection: "row",
		alignItems: "center",
	},
	optionLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
		marginLeft: Spacing.md,
	},
});
