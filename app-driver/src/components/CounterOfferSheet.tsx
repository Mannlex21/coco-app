import { InputField } from "@coco/shared/components/InputField";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import { View, StyleSheet } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { formatMoney } from "@/utils/orderUi";
import { parseAmount } from "@coco/shared/utils/numberInput";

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
	const form = useFormErrors();

	useEffect(() => {
		if (visible) setText("");
	}, [visible]);

	// Vacío no es cero.
	const amount = text.trim() ? parseAmount(text) : NaN;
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
				<InputField money
					value={text}
					onChangeText={setText}
					placeholder="Tu tarifa (MXN)"
					keyboardType="decimal-pad"
					autoFocus
					{...keys.last(0)}
					flush
					style={{ fontSize: FontSize.lg }}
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
				<SheetActions notice={form.notice}
					onCancel={onCancel}
					confirmTitle="Enviar propuesta"
					onConfirm={() => (valid ? onSubmit(amount) : form.notice.show("error", text.trim() ? hint : "Escribe tu tarifa"))}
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
});
