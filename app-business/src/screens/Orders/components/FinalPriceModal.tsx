import { useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { AnimatedModal, InputField, PrimaryButton } from "@coco/shared/components";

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
	const [value, setValue] = useState(String(estimate));
	const amount = Number(value);
	const valid = value.trim() !== "" && !Number.isNaN(amount) && amount >= 0;

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Monto final del servicio</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				El precio era aproximado (${estimate.toFixed(2)}). Escribe lo que cobraste en total.
			</Text>
			<InputField
				label="Monto final (MXN)"
				placeholder="0.00"
				value={value}
				keyboardType="numeric"
				onChangeText={setValue}
				editable={!loading}
				showLabel
			/>
			<PrimaryButton
				title="Cerrar cita"
				disabled={!valid}
				loading={loading}
				onPress={() => valid && onConfirm(amount)}
			/>
			<Text
				onPress={onClose}
				style={{ color: colors.textSecondaryLight, textAlign: "center", fontWeight: FontWeight.semibold, padding: Spacing.sm }}
			>
				Cancelar
			</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
