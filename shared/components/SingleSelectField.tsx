import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { SelectField } from "@coco/shared/components/SelectField";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface SingleSelectOption {
	value: string;
	label: string;
	icon?: keyof typeof Ionicons.glyphMap;
}

interface Props {
	label?: string;
	title?: string;
	placeholder?: string;
	options: SingleSelectOption[];
	value: string | null | undefined;
	onChange: (value: string) => void;
	disabled?: boolean;
	error?: string | null;
	/** Sin el margen exterior, cuando la pantalla ya separa. */
	flush?: boolean;
}

/**
 * Selector único: muestra lo elegido y, al tocarlo, abre una hoja desde abajo con la lista. Elegir una opción la aplica y
 * cierra la hoja (sin «Listo»). La hoja deja ver la pantalla
 * de atrás y se cierra también deslizando la pestaña hacia abajo o con «Cerrar». Es la pareja de `MultiSelectField`; sustituye a las filas de chips cuando solo cabe una.
 */
export const SingleSelectField = ({ label, title, placeholder = "Selecciona una opción", options, value, onChange, disabled, error, flush }: Props) => {
	const { colors } = useTheme();
	const [open, setOpen] = useState(false);
	const chosen = options.find((o) => o.value === value);
	const { height } = useWindowDimensions();

	return (
		<View style={!flush && styles.field}>
			<SelectField
				label={label}
				value={chosen?.label}
				placeholder={placeholder}
				disabled={disabled}
				left={chosen?.icon ? <Ionicons name={chosen.icon} size={20} color={colors.textPrimaryLight} /> : undefined}
				onPress={() => setOpen(true)}
				accessibilityLabel={`${label ?? title ?? "Opción"}: ${chosen?.label ?? placeholder}`}
				{...(error !== undefined && { error })}
			/>
			<AnimatedModal
				visible={open}
				onRequestClose={() => setOpen(false)}
				variant="sheet"
				handle={<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title ?? label ?? placeholder}</Text>}
			>
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight, maxHeight: height * 0.55 }]}>
					<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
						{options.map((o) => (
							<OptionRow
								key={o.value}
								type="radio"
								label={o.label}
								selected={o.value === value}
								onPress={() => {
									onChange(o.value);
									setOpen(false);
								}}
							/>
						))}
					</ScrollView>
					<SecondaryButton title="Cerrar" onPress={() => setOpen(false)} />
				</View>
			</AnimatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	field: { margin: 5 },
	sheet: { flexShrink: 1, padding: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: Spacing.xs },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
});
