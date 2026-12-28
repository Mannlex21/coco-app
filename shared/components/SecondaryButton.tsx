import {
	TouchableOpacity,
	StyleSheet,
	ViewStyle,
} from "react-native";
import { Text, fitButtonText } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface SecondaryButtonProps {
	title: string;
	onPress: () => void;
	disabled?: boolean;
	style?: ViewStyle;
}

/** Botón con borde para acciones de salida (Cancelar, Cerrar, Ahora no), a juego con PrimaryButton. */
export const SecondaryButton: React.FC<SecondaryButtonProps> = ({ title, onPress, disabled = false, style }) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			style={[styles.btn, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }, disabled && styles.disabled, style]}
			onPress={onPress}
			disabled={disabled}
			activeOpacity={0.7}
		>
			<Text {...fitButtonText(title)} style={[styles.text, { color: colors.textPrimaryLight }]}>{title}</Text>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	btn: {
		paddingVertical: 5, // con el borde, 2 líneas de 18 caben en 48
		paddingHorizontal: 16,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 48,
	},
	disabled: { opacity: 0.6 },
	text: { fontWeight: FontWeight.semibold, fontSize: 15, lineHeight: 18, textAlign: "center" },
});
