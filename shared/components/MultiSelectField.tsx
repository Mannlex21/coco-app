import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface MultiSelectOption {
	value: string;
	label: string;
}

interface Props {
	label: string;
	title?: string;
	placeholder?: string;
	options: MultiSelectOption[];
	values: string[];
	onChange: (values: string[]) => void;
	disabled?: boolean;
}

/**
 * Campo de selección múltiple: muestra lo elegido y, al tocarlo, abre una hoja desde abajo con la lista para
 * marcar. Mantiene limpio el formulario aunque la lista crezca. Los cambios se aplican con «Listo».
 */
export const MultiSelectField = ({ label, title, placeholder = "Ninguna", options, values, onChange, disabled }: Props) => {
	const { colors } = useTheme();
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<string[]>(values);

	const show = () => {
		setDraft(values);
		setOpen(true);
	};
	const toggle = (value: string) => setDraft((d) => (d.includes(value) ? d.filter((v) => v !== value) : [...d, value]));
	const chosen = options.filter((o) => values.includes(o.value));

	return (
		<View style={styles.field}>
			<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{label}</Text>
			<TouchableOpacity
				onPress={show}
				disabled={disabled}
				activeOpacity={0.7}
				accessibilityRole="button"
				accessibilityLabel={`${label}: ${chosen.length ? chosen.map((c) => c.label).join(", ") : placeholder}`}
				style={[styles.box, { backgroundColor: colors.inputBg, borderColor: colors.borderLight }, disabled && { opacity: 0.5 }]}
			>
				<Text numberOfLines={1} style={[styles.summary, { color: chosen.length ? colors.textPrimaryLight : colors.textSecondaryLight }]}>
					{chosen.length ? chosen.map((c) => c.label).join(", ") : placeholder}
				</Text>
				{chosen.length > 0 && (
					<View style={[styles.count, { backgroundColor: colors.businessBg }]}>
						<Text style={{ color: colors.textOnPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.bold }}>{chosen.length}</Text>
					</View>
				)}
				<Ionicons name="chevron-down" size={18} color={colors.textSecondaryLight} />
			</TouchableOpacity>

			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title ?? label}</Text>
					<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
						{options.map((o) => {
							const on = draft.includes(o.value);
							return (
								<TouchableOpacity
									key={o.value}
									onPress={() => toggle(o.value)}
									activeOpacity={0.7}
									accessibilityRole="checkbox"
									accessibilityState={{ checked: on }}
									style={[styles.option, { borderColor: on ? colors.businessBg : colors.borderLight, backgroundColor: colors.backgroundLight }]}
								>
									<Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? colors.businessBg : colors.textSecondaryLight} />
									<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, flex: 1 }}>{o.label}</Text>
								</TouchableOpacity>
							);
						})}
					</ScrollView>
					<SheetActions
						cancelTitle="Cancelar"
						onCancel={() => setOpen(false)}
						confirmTitle="Listo"
						onConfirm={() => {
							onChange(options.filter((o) => draft.includes(o.value)).map((o) => o.value));
							setOpen(false);
						}}
					/>
				</View>
			</AnimatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	field: { marginHorizontal: 5, marginBottom: 5 },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: 10, marginBottom: 8 },
	box: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 48, borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md },
	summary: { flex: 1, fontSize: FontSize.md },
	count: { minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: Spacing.xs },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
	option: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.md, padding: Spacing.md },
});
