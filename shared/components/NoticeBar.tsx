import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export const NOTICE_HEIGHT = 48;

interface Props {
	icon: keyof typeof Ionicons.glyphMap;
	/** Color del tipo de aviso: solo el icono y el borde. */
	accent: string;
	text: string;
	onPress: () => void;
}

/** El recuadro de aviso de una línea (§7.5). */
export const NoticeBar = ({ icon, accent, text, onPress }: Props) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			style={[styles.notice, { backgroundColor: colors.surfaceLight, borderColor: accent }]}
			onPress={onPress}
			activeOpacity={0.85}
			accessibilityRole="alert"
		>
			<Ionicons name={icon} size={20} color={accent} />
			<Text style={[styles.text, { color: colors.textPrimaryLight }]} numberOfLines={1}>
				{text}
			</Text>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	notice: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		height: NOTICE_HEIGHT,
		width: "100%",
		// El mismo ancho máximo que el botón de guardar (tablet).
		maxWidth: 640,
		alignSelf: "center",
		paddingHorizontal: Spacing.md,
		borderRadius: BorderRadius.md,
		// Blanco y sin sombra (Sol 5): se separa del fondo por el borde.
		borderWidth: 1,
	},
	text: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
