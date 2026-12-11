import { useState } from "react";
import { ScrollView, View, TouchableOpacity, StyleSheet } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { multilineHeight } from "@coco/shared/components/InputField";
import { Text, TextInput } from "@coco/shared/components/Typography";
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

	const needsNote = choice !== null && choice === noteRequiredFor;
	const canConfirm =
		choice !== null && (!needsNote || note.trim().length > 0);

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
						<TouchableOpacity
							key={c.id}
							onPress={() => setChoice(c.id)}
							style={[
								styles.option,
								{
									borderColor: selected
										? colors.driverBg
										: colors.borderLight,
									backgroundColor: selected
										? colors.warningLight
										: colors.backgroundLight,
								},
							]}
						>
							<Text
								style={{
									color: colors.textPrimaryLight,
									fontSize: FontSize.md,
								}}
							>
								{c.label}
							</Text>
						</TouchableOpacity>
					);
				})}
				{notePlaceholder && choice !== null && (
					<TextInput
						value={note}
						onChangeText={setNote}
						placeholder={notePlaceholder}
						placeholderTextColor={colors.textSecondaryLight}
						maxLength={200}
						multiline
						style={[
							styles.input,
							{
								color: colors.textPrimaryLight,
								borderColor: colors.borderLight,
							},
						]}
					/>
				)}
				</ScrollView>
				<View style={styles.actions}>
					<TouchableOpacity style={styles.action} onPress={close}>
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontWeight: FontWeight.semibold,
							}}
						>
							Cancelar
						</Text>
					</TouchableOpacity>
					<TouchableOpacity
						style={[
							styles.action,
							{ opacity: canConfirm ? 1 : 0.4 },
						]}
						disabled={!canConfirm}
						onPress={() => {
							const result = [
								choice as string,
								note.trim(),
							] as const;
							setChoice(null);
							setNote("");
							onConfirm(...result);
						}}
					>
						<Text
							style={{
								color: destructive
									? colors.error
									: colors.driverBg,
								fontWeight: FontWeight.bold,
							}}
						>
							{confirmLabel}
						</Text>
					</TouchableOpacity>
				</View>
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
	option: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		minHeight: multilineHeight(4),
		textAlignVertical: "top",
	},
	actions: {
		flexDirection: "row",
		justifyContent: "flex-end",
		gap: Spacing.lg,
		paddingTop: Spacing.sm,
	},
	action: { padding: Spacing.sm },
});
