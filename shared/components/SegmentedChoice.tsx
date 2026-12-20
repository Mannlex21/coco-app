import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Option<T extends string> {
	value: T;
	label: string;
	icon?: keyof typeof Ionicons.glyphMap;
}

interface Props<T extends string> {
	/** Título sobre el selector; sin él queda solo el selector. */
	label?: string;
	value: T;
	options: Option<T>[];
	onChange: (value: T) => void;
	disabled?: boolean;
	/** Texto de ayuda bajo el selector. */
	hint?: string;
}

/** Selector de una opción entre pocas (mismo estilo que el de Lista/Cuadrícula). */
export function SegmentedChoice<T extends string>({ label, value, options, onChange, disabled, hint }: Props<T>) {
	const { colors } = useTheme();
	const accent = useRoleColor();
	return (
		<View style={[styles.container, disabled && styles.disabled]}>
			{!!label && <Text style={[styles.label, { color: colors.textSecondaryLight }]}>{label}</Text>}
			<View style={[styles.row, !!label && styles.rowBelowLabel, { borderColor: colors.borderLight }]}>
				{options.map((o) => {
					const active = o.value === value;
					const fg = active ? colors.textOnPrimary : colors.textPrimaryLight;
					return (
						<TouchableOpacity
							key={o.value}
							style={[styles.option, active && { backgroundColor: accent }]}
							onPress={() => onChange(o.value)}
							disabled={disabled}
							activeOpacity={0.9}
						>
							{!!o.icon && <Ionicons name={o.icon} size={17} color={active ? colors.textOnPrimary : colors.textSecondaryLight} />}
							{/* Un texto largo se achica antes de partirse o salirse. */}
							<Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.optionText, { color: fg }]}>
								{o.label}
							</Text>
						</TouchableOpacity>
					);
				})}
			</View>
			{!!hint && <Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{hint}</Text>}
		</View>
	);
}

const styles = StyleSheet.create({
	container: {},
	disabled: { opacity: 0.5 },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.bold, marginBottom: 8, marginTop: 10 },
	row: { flexDirection: "row", borderWidth: 1, borderRadius: BorderRadius.md, overflow: "hidden" },
	rowBelowLabel: { marginTop: 5 },
	option: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 8, gap: 8 },
	optionText: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	hint: { fontSize: FontSize.sm, marginTop: Spacing.xs },
});
