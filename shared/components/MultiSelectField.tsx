import { OptionRow } from "@coco/shared/components/OptionRow";
import { SelectField } from "@coco/shared/components/SelectField";
import { useState } from "react";
import { ScrollView, StyleSheet, View  } from "react-native";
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
			<SelectField
				label={label}
				value={chosen.map((c) => c.label).join(", ")}
				placeholder={placeholder}
				disabled={disabled}
				onPress={show}
				accessibilityLabel={`${label}: ${chosen.length ? chosen.map((c) => c.label).join(", ") : placeholder}`}
			/>

			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title ?? label}</Text>
					<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
						{options.map((o) => {
							const on = draft.includes(o.value);
							return (
								<OptionRow key={o.value} type="check" label={o.label} selected={on} onPress={() => toggle(o.value)} />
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
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: Spacing.xs },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
});
