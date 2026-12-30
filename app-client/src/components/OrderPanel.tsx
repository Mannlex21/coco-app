import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { measuredLine } from "@coco/shared/core/productOptions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { cartItemUnitPrice, useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { CartBar } from "@/components/CartBar";
import { formatMoney } from "@/utils/orderUi";

/** Lo que ocupa a la derecha del menú: la tarjeta (360) y su margen. */
export const PANEL_WIDTH = 360 + Spacing.lg;
const NONE: CartItem[] = [];

/** «Tu pedido» junto al menú (pantalla ancha): lo que ya llevas de este negocio y el paso al carrito. */
export const OrderPanel = ({ businessId, minOrder, kind }: { businessId: string; minOrder: number; /** Pestaña que se ve; sin ella (búsqueda), ambos. */ kind?: "product" | "service" }) => {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const products = useAppStore((s) => (kind !== "service" && s.cartBusinessId === businessId ? s.cart : NONE));
	const services = useAppStore((s) => (kind !== "product" && s.serviceBusinessId === businessId ? s.serviceCart : NONE));
	const lines = [...products, ...services];
	const missing = minOrder - products.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Tu pedido</Text>
			{lines.length === 0 ? (
				<Text style={{ color: colors.textSecondaryLight }}>{kind === "service" ? "Agrega servicios para agendar." : "Agrega productos para armar tu pedido."}</Text>
			) : (
				<>
					<ScrollView style={{ maxHeight: height * 0.35 }} contentContainerStyle={styles.lines}>
						{lines.map((i) => (
							<View key={i.lineId} style={styles.line}>
								<Text style={[styles.qty, { color: colors.clientBg }]}>{measuredLine(i.productName, i.quantity, i.sale?.unit)?.amount ?? `${i.quantity}×`}</Text>
								<Text style={{ flex: 1, color: colors.textPrimaryLight }} numberOfLines={2}>{measuredLine(i.productName, i.quantity, i.sale?.unit)?.name ?? i.productName}</Text>
								<Text style={[styles.price, { color: colors.textPrimaryLight }]}>{formatMoney(cartItemUnitPrice(i) * i.quantity)}</Text>
							</View>
						))}
					</ScrollView>
					{products.length > 0 && minOrder > 0 && (
						<Text style={[styles.note, { color: missing > 0 ? colors.warning : colors.success }]}>
							{missing > 0 ? `Te faltan ${formatMoney(missing)} para el mínimo de ${formatMoney(minOrder)}` : `Ya cumples el mínimo de ${formatMoney(minOrder)}`}
						</Text>
					)}
					<View style={[styles.actions, { borderTopColor: colors.borderLight }]}>
						<CartBar variant="panel" businessId={businessId} kind={kind} />
					</View>
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.sm + Spacing.xs, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	lines: { gap: Spacing.xs },
	line: { flexDirection: "row", gap: Spacing.sm },
	qty: { fontWeight: FontWeight.bold },
	price: { fontWeight: FontWeight.bold },
	note: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	actions: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.sm },
});
