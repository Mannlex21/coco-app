import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface MarkProps {
	selected: boolean;
	/** radio: una sola opción. check: varias. */
	type: "radio" | "check";
	size?: number;
}

/** La marca de elegido de todas las listas. */
export const SelectionMark = ({ selected, type, size = 22 }: MarkProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const name = type === "radio" ? (selected ? "radio-button-on" : "radio-button-off") : selected ? "checkbox" : "square-outline";
	return <Ionicons name={name} size={size} color={selected ? accent : colors.textSecondaryLight} />;
};

interface RowProps extends Omit<MarkProps, "size"> {
	label: string;
	hint?: string;
	/** Texto al otro extremo (p. ej. «+$10»). */
	trailing?: string;
	/** Entre la marca y el texto (p. ej. una foto). */
	media?: ReactNode;
	onPress: () => void;
	disabled?: boolean;
	/** Sin marco: dentro de una lista que ya separa los renglones. */
	plain?: boolean;
	style?: StyleProp<ViewStyle>;
}

/** Renglón de opción: marca, texto y, si hace falta, ayuda o precio. */
export const OptionRow = ({ selected, type, label, hint, trailing, media, onPress, disabled, plain, style }: RowProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	return (
		<TouchableOpacity
			style={[
				styles.row,
				!plain && [styles.boxed, { borderColor: selected ? accent : colors.borderLight, backgroundColor: colors.surfaceLight }],
				disabled && styles.disabled,
				style,
			]}
			onPress={onPress}
			disabled={disabled}
			activeOpacity={0.7}
			accessibilityRole={type === "radio" ? "radio" : "checkbox"}
			accessibilityState={{ checked: selected, disabled }}
		>
			<SelectionMark type={type} selected={selected} />
			{media}
			<View style={styles.text}>
				<Text style={[styles.label, { color: colors.textPrimaryLight, fontWeight: selected ? FontWeight.semibold : FontWeight.regular }]}>{label}</Text>
				{!!hint && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{hint}</Text>}
			</View>
			{!!trailing && <Text style={{ color: colors.textSecondaryLight }}>{trailing}</Text>}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, minHeight: 48 },
	boxed: { borderWidth: 1, borderRadius: BorderRadius.md },
	disabled: { opacity: 0.5 },
	text: { flex: 1 },
	label: { fontSize: FontSize.md },
});
