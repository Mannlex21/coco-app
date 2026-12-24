import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { OfferInfo } from "@/components/OfferInfo";
import { useDriverActions } from "@/hooks/useDriverActions";
import { isOffer, useDriverStore } from "@/hooks/useDriverStore";
import { driverShare, formatMoney, isErrand, orderTitle } from "@/utils/orderUi";

/**
 * Oferta nueva encima de cualquier pantalla, con Aceptar y Rechazar. Un mandado no se acepta desde aquí: lleva dinero y
 * contraoferta, así que abre su detalle.
 */
export const OfferAlert = ({ navigation }: { navigation: any }) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { label } = useErrandTypes();
	const { acceptOffer, rejectOffer } = useDriverActions();
	const orders = useDriverStore((state) => state.orders);
	const isOnline = useDriverStore((state) => state.isOnline);
	// Las que ya cerró sin responder: siguen en la lista de ofertas, pero no vuelven a saltar.
	const [seen, setSeen] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const offer = isOnline ? orders.find((o) => isOffer(o) && !seen.includes(o.id)) : undefined;

	const close = () => offer && setSeen((ids) => [...ids, offer.id]);
	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (err: any) {
			showDialog({ title: "No se pudo completar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};
	const errand = !!offer && isErrand(offer);

	return (
		<AnimatedModal visible={!!offer} onRequestClose={close} variant="sheet" dismissOnBackdrop={false}>
			{offer && (
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.bold }}>
						{errand ? "MANDADO DISPONIBLE" : "PEDIDO DISPONIBLE"}
					</Text>
					<Text style={[styles.money, { color: colors.textPrimaryLight }]}>
						{errand ? `Tarifa ${formatMoney(offer.deliveryCost)}` : `Tu parte ${formatMoney(driverShare(offer))}`}
					</Text>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{orderTitle(offer, label)}</Text>
					{!!offer.pickupArea && <Text style={{ color: colors.textSecondaryLight }}>Recoger: {offer.pickupArea}</Text>}
					{!!offer.deliveryArea && <Text style={{ color: colors.textSecondaryLight }}>Entregar: {offer.deliveryArea}</Text>}
					<OfferInfo order={offer} />
					<View style={styles.row}>
						<SecondaryButton
							title="Rechazar"
							style={styles.button}
							disabled={busy}
							onPress={() => void run(() => rejectOffer(offer.id))}
						/>
						<PrimaryButton
							title={errand ? "Ver mandado" : "Aceptar"}
							style={styles.button}
							loading={busy}
							onPress={() => {
								if (errand) {
									close();
									return navigation.navigate("OrderDetail", { orderId: offer.id });
								}
								void run(async () => {
									await acceptOffer(offer.id);
									navigation.navigate("MyRoute");
								});
							}}
						/>
					</View>
					<SecondaryButton
						title="Ver detalles"
						onPress={() => {
							close();
							navigation.navigate("OrderDetail", { orderId: offer.id });
						}}
					/>
				</View>
			)}
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	money: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	row: { flexDirection: "row", gap: Spacing.sm },
	button: { flex: 1, width: "auto" },
});
