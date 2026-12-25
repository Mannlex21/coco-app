import { parseAmount } from "@coco/shared/utils/numberInput";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { formatMoney } from "@/screens/Orders/orderUi";

interface Props {
	visible: boolean;
	/** Envío configurado: lo que se ofrece por defecto al repartidor. */
	defaultPrice: number;
	/** Envío pactado con el cliente: es el mínimo que se puede ofrecer (menos afectaría al repartidor). */
	agreedPrice: number;
	loading?: boolean;
	onClose: () => void;
	onOffer: (price: number) => void;
}

/** El negocio fija lo que ofrece al repartidor independiente (lo pactado o más; lo de más lo cubre él); el repartidor lo acepta o no. */
export const IndependentOfferSheet = ({ visible, ...rest }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={rest.onClose} variant="sheet">
		{/* Se desmonta al cerrar: cada apertura vuelve a empezar con el precio configurado. */}
		<Sheet {...rest} />
	</AnimatedModal>
);

const Sheet = ({ defaultPrice, agreedPrice, loading, onClose, onOffer }: Omit<Props, "visible">) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const [text, setText] = useState(defaultPrice > 0 ? String(defaultPrice) : "");
	const [error, setError] = useState<string | null>(null);
	const form = useFormErrors();
	const price = parseAmount(text);
	const min = Math.max(agreedPrice, 0.01);
	const valid = text.trim() !== "" && Number.isFinite(price) && price >= min && price <= 99000;
	const covered = valid ? Math.max(Math.round((price - agreedPrice) * 100) / 100, 0) : 0;

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Ofrecer a repartidores independientes</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				Este es el envío que le ofreces al repartidor. Puedes ofrecer lo pactado con el cliente o más para agilizar la entrega, nunca menos. Si ninguno lo acepta en el tiempo de espera, podrás ofrecerlo de nuevo con otro precio.
			</Text>
			<InputField money
				label="Envío que ofreces (MXN)"
				showLabel
				placeholder="0.00"
				keyboardType="numeric"
				maxLength={8}
				value={text}
				error={error}
				onChangeText={(v) => {
					setText(v);
					setError(null);
				}}
				{...keys.last(0)}
			/>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				Pactado con el cliente: {formatMoney(agreedPrice)} (mínimo).
			</Text>
			{covered > 0 && (
				<View style={[styles.note, { borderColor: colors.warning }]}>
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
						Tú cubres {formatMoney(covered)} de más: el repartidor se queda con su parte del efectivo y tú recibes el pedido menos esa diferencia.
					</Text>
				</View>
			)}
			<SheetActions notice={form.notice}
				cancelTitle="Cancelar"
				confirmTitle="Ofrecer"
				loading={loading}
				onCancel={onClose}
				onConfirm={() => {
					if (!valid) {
						const message = `Escribe de ${formatMoney(min)} a $99,000`;
						setError(message);
						return form.notice.show("error", message);
					}
					onOffer(Math.round(price * 100) / 100);
				}}
			/>
		</View>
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
	note: { borderWidth: 1, borderRadius: BorderRadius.md, padding: Spacing.sm },
});
