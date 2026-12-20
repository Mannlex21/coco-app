import { useState } from "react";
import { PaySheet } from "@coco/shared/components/PaySheet";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StyleSheet, View } from "react-native";
import { useOrderCardPayment } from "@/hooks/useOrderCardPayment";
import { formatMoney } from "@/utils/orderUi";

/**
 * Con tarjeta y sin cobrar. Un pedido se cobra al confirmarlo: aquí solo queda si ese cobro se interrumpió. Un mandado
 * se paga aquí cuando ya tiene repartidor.
 */
export const CardDue = ({ order }: { order: Order }) => {
	const { colors } = useTheme();
	const payment = useOrderCardPayment();
	const [visible, setVisible] = useState(false);

	const errand = order.kind === "errand";
	const due = errand ? order.deliveryCost : order.total;

	const charge = async (card: unknown) => {
		const status = await payment.charge(order.id, card);
		if (status === "approved") {
			return {
				title: "Pago recibido",
				message: errand ? "Tu repartidor ya puede empezar." : "El negocio ya puede ver tu pedido.",
				intent: "success" as const,
			};
		}
		return status === "refunding"
			? {
					title: "Pago devuelto",
					message: "El pedido ya no estaba disponible. Te devolvemos el cargo a tu tarjeta.",
				}
			: { title: "Pago en revisión", message: "No vuelvas a pagar: tu pedido se actualiza solo." };
	};

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.warning }]}>
			<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>Falta tu pago</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				{errand
					? "Un repartidor tomó tu mandado. Paga la tarifa en 15 minutos para que empiece; si no, se cancela."
					: "El negocio recibe tu pedido cuando lo pagues. Si no pagas en 15 minutos, se cancela."}
			</Text>
			<PrimaryButton title={`Pagar ${formatMoney(due)}`} onPress={() => setVisible(true)} />
			<PaySheet
				visible={visible}
				onClose={() => setVisible(false)}
				balance={due}
				dueAmount={null}
				onCardForm={(saved) => payment.cardForm(order.id, saved)}
				onCharge={charge}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
});
