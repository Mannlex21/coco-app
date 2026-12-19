import { OptionRow } from "@coco/shared/components/OptionRow";
import { InputField } from "@coco/shared/components/InputField";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import { ScrollView, View, StyleSheet  } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { Text } from "@coco/shared/components/Typography";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

export interface Choice {
	id: string;
	label: string;
}

interface Props {
	visible: boolean;
	title: string;
	choices: Choice[];
	// Si se indica, tras elegir se pide una nota (obligatoria con la opción `noteRequiredFor`).
	notePlaceholder?: string;
	noteRequiredFor?: string;
	confirmLabel: string;
	destructive?: boolean;
	onCancel: () => void;
	onConfirm: (choiceId: string, note: string) => void;
}

/** Hoja para elegir un motivo (y, opcionalmente, añadir una nota). */
export const ChoiceSheet = ({
	visible,
	title,
	choices,
	notePlaceholder,
	noteRequiredFor,
	confirmLabel,
	destructive,
	onCancel,
	onConfirm,
}: Props) => {
	const { colors } = useTheme();
	const [choice, setChoice] = useState<string | null>(null);
	const [note, setNote] = useState("");
	const form = useFormErrors();

	const needsNote = choice !== null && choice === noteRequiredFor;
	const { errorOf, validate } = form.check({
		choice: choice === null && "Elige una opción",
		note: needsNote && !note.trim() && "Escribe los detalles",
	});

	const close = () => {
		setChoice(null);
		setNote("");
		onCancel();
	};

	return (
		<AnimatedModal visible={visible} onRequestClose={close} variant="sheet">
			<View
				style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}
			>
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					{title}
				</Text>
				{/* Con el teclado abierto la hoja se encoge y esto se desplaza; los botones siguen visibles. */}
				<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				{choices.map((c) => {
					const selected = c.id === choice;
					return (
						<OptionRow key={c.id} type="radio" label={c.label} selected={selected} onPress={() => setChoice(c.id)} />
					);
				})}
				<FieldError flush message={errorOf("choice")} />
				{notePlaceholder && choice !== null && (
					<InputField
						value={note}
						onChangeText={setNote}
						placeholder={notePlaceholder}
						maxLength={200}
						multiline
						flush
						lines={4}
					/>
				)}
				{needsNote && <FieldError flush message={errorOf("note")} />}
				</ScrollView>
				<SheetActions notice={form.notice}
					onCancel={close}
					confirmTitle={confirmLabel}
					danger={destructive}
					onConfirm={() => {
						if (!validate()) return;
						const result = [choice as string, note.trim()] as const;
						setChoice(null);
						setNote("");
						onConfirm(...result);
					}}
				/>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
	title: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
});
