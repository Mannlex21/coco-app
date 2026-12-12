import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "@/screens/Orders/orderUi";

interface Props {
	visible: boolean;
	/** Envío configurado: lo que se ofrece por defecto al repartidor. */
	defaultPrice: number;
	/** Lo que pagó el cliente por el envío (0 si fue gratis). */
	clientPaid: number;
	loading?: boolean;
	onClose: () => void;
	onOffer: (price: number) => void;
}

/** Con tarifas propias, el negocio fija lo que ofrece al repartidor independiente; el repartidor lo acepta o no. */
export const IndependentOfferSheet = ({ visible, ...rest }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={rest.onClose} variant="sheet">
		{/* Se desmonta al cerrar: cada apertura vuelve a empezar con el precio configurado. */}
		<Sheet {...rest} />
	</AnimatedModal>
);

const Sheet = ({ defaultPrice, clientPaid, loading, onClose, onOffer }: Omit<Props, "visible">) => {
	const { colors } = useTheme();
	const [text, setText] = useState(defaultPrice > 0 ? String(defaultPrice) : "");
	const [error, setError] = useState<string | null>(null);
	const price = Number(text.replace(",", "."));
	const valid = text.trim() !== "" && Number.isFinite(price) && price > 0 && price <= 1000;
	const covered = valid ? Math.max(Math.round((price - clientPaid) * 100) / 100, 0) : 0;

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Ofrecer a repartidores independientes</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				Este es el envío que le ofreces al repartidor. Si ninguno lo acepta en el tiempo de espera, podrás ofrecerlo de nuevo con otro precio.
			</Text>
			<InputField
				label="Envío que ofreces (MXN)"
				showLabel
				placeholder="0.00"
				keyboardType="numeric"
				maxLength={7}
				value={text}
				error={error}
				onChangeText={(v) => {
					setText(v);
					setError(null);
				}}
			/>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				El cliente pagó {formatMoney(clientPaid)} de envío.
			</Text>
			{covered > 0 && (
				<View style={[styles.note, { borderColor: colors.warning }]}>
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
						Tú cubres {formatMoney(covered)}: el repartidor se queda con su parte del efectivo y tú recibes el pedido menos esa diferencia.
					</Text>
				</View>
			)}
			<SheetActions
				cancelTitle="Cancelar"
				confirmTitle="Ofrecer"
				loading={loading}
				disabled={!valid}
				onCancel={onClose}
				onConfirm={() => {
					if (!valid) return setError("Escribe un monto entre $0.01 y $1,000.");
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
