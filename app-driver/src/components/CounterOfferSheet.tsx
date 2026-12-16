import { useEffect, useState } from "react";
import { View, StyleSheet } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { formatMoney } from "@/utils/orderUi";
import { parseAmount } from "@/utils/money";

interface Props {
	visible: boolean;
	proposedFee: number; // tarifa que propuso el cliente
	minFee: number; // mínimo que fija la plataforma para este tipo de mandado
	onCancel: () => void;
	onSubmit: (amount: number) => void;
}

/** Hoja para proponer otra tarifa en un mandado. */
export const CounterOfferSheet = ({
	visible,
	proposedFee,
	minFee,
	onCancel,
	onSubmit,
}: Props) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const [text, setText] = useState("");

	useEffect(() => {
		if (visible) setText("");
	}, [visible]);

	const amount = parseAmount(text);
	const valid =
		Number.isFinite(amount) && amount >= minFee && amount !== proposedFee;
	const hint = !text.trim()
		? `El cliente propone ${formatMoney(proposedFee)}. Mínimo permitido: ${formatMoney(minFee)}.`
		: !Number.isFinite(amount)
			? "Escribe un monto válido."
			: amount < minFee
				? `La tarifa mínima es ${formatMoney(minFee)}.`
				: amount === proposedFee
					? "Es la misma tarifa del cliente: acepta el mandado."
					: "El cliente verá tu propuesta y decidirá.";

	return (
		<AnimatedModal
			visible={visible}
			onRequestClose={onCancel}
			variant="sheet"
		>
			<View
				style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}
			>
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					Contraofertar tarifa
				</Text>
				<TextInput
					value={text}
					onChangeText={setText}
					placeholder="Tu tarifa (MXN)"
					placeholderTextColor={colors.textSecondaryLight}
					keyboardType="decimal-pad"
					autoFocus
					{...keys.last(0)}
					style={[
						styles.input,
						{
							color: colors.textPrimaryLight,
							borderColor: colors.borderLight,
						},
					]}
				/>
				<Text
					style={{
						color:
							text.trim() && !valid
								? colors.error
								: colors.textSecondaryLight,
						fontSize: FontSize.sm,
					}}
				>
					{hint}
				</Text>
				<SheetActions
					onCancel={onCancel}
					confirmTitle="Enviar propuesta"
					disabled={!valid}
					onConfirm={() => onSubmit(amount)}
				/>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		fontSize: FontSize.lg,
	},
});
