import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Título del modal (y de la fila). */
	title: string;
	value: string;
	/** Sin `onChange` la nota es de solo lectura (el negocio ve lo que escribió el cliente). */
	onChange?: (value: string) => void;
	placeholder?: string;
	maxLength?: number;
	/** Texto de ayuda bajo el campo del modal. */
	hint?: string;
}

/**
 * Fila-botón de una instrucción: muestra la nota en máximo 2 líneas (con «…» si es más larga) y, al tocarla, abre una
 * hoja inferior con el texto completo: editable para el cliente, de solo lectura para el negocio.
 */
export const NoteButton = ({ title, value, onChange, placeholder = "Agregar nota", maxLength = 200, hint }: Props) => {
	const { colors } = useTheme();
	const [open, setOpen] = useState(false);
	const hasValue = value.trim().length > 0;
	// Sin nota y sin poder escribir no hay nada que abrir.
	if (!onChange && !hasValue) return null;

	return (
		<>
			<TouchableOpacity
				style={[styles.row, { backgroundColor: colors.inputBg }]}
				onPress={() => setOpen(true)}
				activeOpacity={0.7}
				accessibilityRole="button"
				accessibilityLabel={title}
			>
				<Ionicons name="document-text-outline" size={20} color={colors.textSecondaryLight} />
				<Text
					style={[styles.text, { color: hasValue ? colors.textPrimaryLight : colors.textSecondaryLight }]}
					numberOfLines={2}
					ellipsizeMode="tail"
				>
					{hasValue ? value : placeholder}
				</Text>
				<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
			</TouchableOpacity>

			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<NoteSheet
					title={title}
					value={value}
					onChange={onChange}
					placeholder={placeholder}
					maxLength={maxLength}
					hint={hint}
					onClose={() => setOpen(false)}
				/>
			</AnimatedModal>
		</>
	);
};

const NoteSheet = ({
	title,
	value,
	onChange,
	placeholder,
	maxLength,
	hint,
	onClose,
}: Required<Pick<Props, "title" | "value" | "placeholder" | "maxLength">> &
	Pick<Props, "onChange" | "hint"> & { onClose: () => void }) => {
	const { colors } = useTheme();
	// AnimatedModal desmonta esto al cerrar: el borrador se reinicia en cada apertura.
	const [draft, setDraft] = useState(value);

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
			{onChange ? (
				<>
					<TextInput
						style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textPrimaryLight }]}
						placeholder={placeholder}
						placeholderTextColor={colors.textSecondaryLight}
						value={draft}
						onChangeText={setDraft}
						maxLength={maxLength}
						multiline
						autoFocus
					/>
					{!!hint && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{hint}</Text>}
					<SheetActions
						onCancel={onClose}
						confirmTitle="Aceptar"
						onConfirm={() => {
							onChange(draft.trim());
							onClose();
						}}
					/>
				</>
			) : (
				<>
					<ScrollView style={{ maxHeight: 280 }}>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{value}</Text>
					</ScrollView>
					<PrimaryButton title="Cerrar" onPress={onClose} />
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderRadius: BorderRadius.md },
	text: { flex: 1, fontSize: FontSize.md },
	sheet: { padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	input: { minHeight: 100, padding: Spacing.md, borderRadius: BorderRadius.md, textAlignVertical: "top", fontSize: FontSize.md },
});
