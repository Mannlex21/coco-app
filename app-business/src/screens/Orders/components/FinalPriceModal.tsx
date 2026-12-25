import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { moneyInput, parseAmount } from "@coco/shared/utils/numberInput";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { AnimatedModal, InputField, SheetActions } from "@coco/shared/components";

interface Props {
	visible: boolean;
	estimate: number;
	loading: boolean;
	onClose: () => void;
	onConfirm: (amount: number) => void;
}

/** Al cerrar un servicio de precio aproximado, el negocio captura el monto final cobrado. */
export const FinalPriceModal = (props: Props) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse, así el monto se reinicia solo. */}
		<Sheet {...props} />
	</AnimatedModal>
);

const Sheet = ({ estimate, loading, onClose, onConfirm }: Props) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const [value, setValue] = useState(String(estimate));
	const amount = parseAmount(value);
	const valid = value.trim() !== "" && !Number.isNaN(amount) && amount >= 0;
	const form = useFormErrors();
	const { errorOf, validate } = form.check({ amount: !valid && "Escribe un monto de 0 o más" });

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Monto final del servicio</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				El precio era aproximado (${estimate.toFixed(2)}). Escribe lo que cobraste en total.
			</Text>
			<InputField money
				label="Monto final (MXN)"
				placeholder="0.00"
				value={value}
				keyboardType="numeric"
				maxLength={9}
				error={errorOf("amount")}
				onChangeText={(v) => setValue(moneyInput(v))}
				editable={!loading}
				showLabel
				{...keys.last(0)}
			/>
			<SheetActions notice={form.notice}
				onCancel={onClose}
				confirmTitle="Cerrar cita"
				loading={loading}
				onConfirm={() => validate() && onConfirm(amount)}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
