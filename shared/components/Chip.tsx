import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	label: string;
	/** Con `onPress` es una opción para elegir; sin él, una etiqueta informativa. */
	onPress?: () => void;
	active?: boolean;
	disabled?: boolean;
	icon?: keyof typeof Ionicons.glyphMap;
	/** Punto de color antes del texto (leyenda de un mapa o una lista). */
	dot?: string;
	/** Color al estar elegida (sin él, el de la app). */
	activeColor?: string;
	/** Colores de una etiqueta informativa. */
	fg?: string;
	bg?: string;
	style?: StyleProp<ViewStyle>;
	/** Para pantallas que se miran de lejos (la cocina). */
	large?: boolean;
	/** Remate del texto con sus propios colores (una cuenta). Sus `Text` deben repetir el peso: Inter no lo hereda. */
	suffix?: ReactNode;
	/** Para una opción de solo ícono (`label` vacío). */
	accessibilityLabel?: string;
}

/** La píldora de todas las apps: opción blanca con borde que se rellena al elegirla, o etiqueta gris. */
export const Chip = ({ label, onPress, active, disabled, icon, dot, activeColor, fg, bg, style, large, suffix, accessibilityLabel }: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();

	if (!onPress) {
		return (
			<View style={[styles.tag, { backgroundColor: bg ?? colors.inputBg }, style]}>
				<Text style={[styles.tagText, { color: fg ?? colors.textPrimaryLight }]}>{label}</Text>
			</View>
		);
	}

	const fill = activeColor ?? accent;
	const color = active ? (activeColor === colors.textPrimaryLight ? colors.backgroundLight : colors.textOnPrimary) : colors.textPrimaryLight;
	return (
		<TouchableOpacity
			style={[
				styles.chip,
				large && styles.large,
				large && !label && styles.largeIcon,
				{ backgroundColor: active ? fill : colors.surfaceLight, borderColor: active ? fill : colors.borderLight },
				disabled && styles.disabled,
				style,
			]}
			onPress={onPress}
			disabled={disabled}
			activeOpacity={0.8}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			accessibilityState={{ selected: !!active, disabled }}
		>
			{!!icon && <Ionicons name={icon} size={large ? 22 : 18} color={color} />}
			{!!dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
			{!!label && <Text style={[styles.text, large && styles.largeText, { color }]}>
				{label}
				{suffix}
			</Text>}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	chip: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		minHeight: 36,
		paddingHorizontal: Spacing.md,
		paddingVertical: 6,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	text: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, textAlign: "center" },
	large: { minHeight: 44, paddingHorizontal: 18, gap: Spacing.sm },
	largeIcon: { minWidth: 44, paddingHorizontal: 10 },
	largeText: { fontSize: FontSize.xl },
	tag: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: BorderRadius.md },
	tagText: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	disabled: { opacity: 0.5 },
	dot: { width: 10, height: 10, borderRadius: 5 },
});
