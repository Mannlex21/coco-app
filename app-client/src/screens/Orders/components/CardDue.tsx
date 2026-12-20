import { useState } from "react";
import { Card, PaySheet, toSavedCard } from "@coco/shared/components/PaySheet";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { Text } from "@coco/shared/components/Typography";
import type { CardForm } from "@coco/shared/components/CardPaymentModal";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";
import { StyleSheet, View } from "react-native";
import { useClientActions } from "@/hooks/clientOrders";
import { formatMoney } from "@/utils/orderUi";

/** Con tarjeta y sin cobrar: un pedido no llega al negocio y un mandado no puede iniciar hasta que se paga. */
export const CardDue = ({ order, open }: { order: Order; open: boolean }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { reload } = useClientActions();
	// Recién creado el pedido, la hoja se abre sola.
	const [visible, setVisible] = useState(open);

	const errand = order.kind === "errand";
	const due = errand ? order.deliveryCost : order.total;

	const orderPay = async (card?: unknown) => {
		const { data, error } = await supabase.functions.invoke("mp-order-pay", { body: { orderId: order.id, card } });
		if (error) {
			const body = await error.context?.json?.().catch(() => null);
			throw new Error(body?.error ?? "No se pudo conectar con el pago. Inténtalo de nuevo.");
		}
		return data;
	};

	const cardForm = async (saved: Card | null): Promise<CardForm> => {
		const { publicKey, amount, email } = await orderPay();
		const title = `Pagar ${formatMoney(amount)}`;
		return saved
			? { title, publicKey, amount, savedCard: toSavedCard(saved) }
			: { title, publicKey, amount, email };
	};

	const charge = async (card: unknown) => {
		const { status } = await orderPay(card);
		await reload(order.id).catch(() => {});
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
				onCardForm={cardForm}
				onCharge={charge}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
});
