import { Ionicons } from "@expo/vector-icons";
import { Platform, StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	value: number | string;
	onMinus?: () => void;
	onPlus?: () => void;
	minusDisabled?: boolean;
	plusDisabled?: boolean;
	disabled?: boolean;
	/** Relleno del color de la app (sobre tarjetas de producto); sin él, blanco con borde. */
	solid?: boolean;
	/** Chico (36) sobre tarjetas y en renglones; si no, 48 como un campo. */
	small?: boolean;
	/** El número se puede teclear (mayoreo). */
	onType?: (value: number) => void;
	onEndTyping?: () => void;
	minusLabel?: string;
	plusLabel?: string;
	/** El «−» pasa a bote de basura (quitar la línea). */
	trash?: boolean;
	style?: StyleProp<ViewStyle>;
}

/** El contador «− 1 +» de todas las apps. */
export const Stepper = ({
	value,
	onMinus,
	onPlus,
	minusDisabled,
	plusDisabled,
	disabled,
	solid,
	small,
	onType,
	onEndTyping,
	minusLabel = "Quitar uno",
	plusLabel = "Agregar uno",
	trash,
	style,
}: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const color = solid ? colors.textOnPrimary : colors.textPrimaryLight;

	const button = (icon: "remove" | "add" | "trash-outline", onPress: (() => void) | undefined, off: boolean | undefined, label: string) => (
		<TouchableOpacity
			onPress={onPress}
			disabled={off || disabled}
			style={[styles.button, small && styles.smallButton, (off || disabled) && styles.off]}
			hitSlop={6}
			accessibilityRole="button"
			accessibilityLabel={label}
		>
			<Ionicons name={icon} size={icon === "trash-outline" ? 18 : 20} color={icon === "trash-outline" && !solid ? colors.error : color} />
		</TouchableOpacity>
	);

	return (
		<View
			style={[
				styles.box,
				small && styles.small,
				solid ? { backgroundColor: accent, borderColor: accent } : { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong },
				style,
			]}
		>
			{button(trash ? "trash-outline" : "remove", onMinus, minusDisabled, minusLabel)}
			{onType ? (
				<TextInput
					value={value ? String(value) : ""}
					onChangeText={(t) => onType(Number(t.replace(/\D/g, "")))}
					onEndEditing={onEndTyping}
					keyboardType="number-pad"
					maxLength={4}
					selectTextOnFocus
					// En web un campo trae ancho propio (unos 20 caracteres) y empujaba al botón de al lado.
					style={[styles.value, { color }, Platform.OS === "web" && styles.typedWeb]}
					accessibilityLabel="Cantidad"
				/>
			) : (
				<Text style={[styles.value, { color }]}>{value}</Text>
			)}
			{button("add", onPlus, plusDisabled, plusLabel)}
		</View>
	);
};

const styles = StyleSheet.create({
	box: {
		flexDirection: "row",
		alignItems: "center",
		height: 48,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		paddingHorizontal: Spacing.xs,
	},
	small: { height: 36, borderRadius: 18 },
	button: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
	smallButton: { width: 28, height: 34 },
	off: { opacity: 0.35 },
	typedWeb: { width: 56 },
	value: { minWidth: 32, padding: 0, textAlign: "center", fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
