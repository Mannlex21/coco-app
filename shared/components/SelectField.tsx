import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { FieldError } from "@coco/shared/components/FieldError";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	label?: string;
	/** Texto elegido; sin él se muestra `placeholder`. */
	value?: string | null;
	placeholder?: string;
	/** Contenido propio en vez del texto (p. ej. nombre y detalle). */
	children?: ReactNode;
	left?: ReactNode;
	/** Sin él, la flecha hacia abajo. */
	right?: ReactNode;
	onPress: () => void;
	disabled?: boolean;
	/** Pasarlo reserva su renglón, como en `InputField`. */
	error?: string | null;
	accessibilityLabel?: string;
	style?: StyleProp<ViewStyle>;
	/** Para filas apretadas: más bajo y sin flecha. */
	compact?: boolean;
}

/** Campo que abre una lista, un calendario o un mapa: mismo marco que `InputField` (§7.5). */
export const SelectField = (props: Props) => {
	const { label, value, placeholder = "Selecciona una opción", children, left, right, onPress, disabled, error, accessibilityLabel, style, compact } = props;
	const { colors } = useTheme();
	return (
		<View style={style}>
			{!!label && <Text style={[styles.label, { color: colors.textSecondaryLight }]}>{label}</Text>}
			<View
				style={[
					styles.box,
					compact && styles.compactBox,
					{ backgroundColor: disabled ? colors.inputBg : colors.surfaceLight, borderColor: error ? colors.error : colors.borderStrong },
				]}
			>
				<Pressable
					style={[styles.main, compact && styles.compactMain]}
					onPress={onPress}
					disabled={disabled}
					accessibilityRole="button"
					accessibilityLabel={accessibilityLabel ?? label}
				>
					{left}
					<View style={!compact && styles.content}>
						{children ?? (
							<Text numberOfLines={1} style={[styles.value, { color: value && !disabled ? colors.textPrimaryLight : colors.textSecondaryLight }]}>
								{value || placeholder}
							</Text>
						)}
					</View>
					{right === undefined && !compact && <Ionicons name="chevron-down" size={18} color={colors.textSecondaryLight} />}
				</Pressable>
				{right}
			</View>
			{"error" in props && <FieldError flush message={error} />}
		</View>
	);
};

const styles = StyleSheet.create({
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: 6, marginTop: 10 },
	box: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 48 },
	main: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: 15, paddingVertical: Spacing.sm, minHeight: 46 },
	content: { flex: 1 },
	compactBox: { minHeight: 34 },
	compactMain: { minHeight: 32, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
	value: { fontSize: FontSize.md },
});
