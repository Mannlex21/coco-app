import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { lineText } from "@coco/shared/core/productOptions";
import { PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import { MapSheet } from "@coco/shared/components/MapSheet";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { RouteStepper } from "@coco/shared/components/order/RouteStepper";
import { LiveRouteMap } from "@coco/shared/components/OrderTrackingMap";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { paymentNote } from "@coco/shared/constants";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { orderRouteStops, showsLiveRoute } from "@coco/shared/utils/orderRoute";
import { useClientActions } from "@/hooks/clientOrders";
import { useClientStore } from "@/hooks/useClientStore";
import { CardDue } from "@/screens/Orders/components/CardDue";
import { ReceivedPrompt } from "@/screens/Orders/components/ReceivedPrompt";
import { formatMoney, shortOrderId } from "@/utils/orderUi";
import { trackingStatus } from "@/utils/tracking";

/**
 * «Seguir mi pedido»: el mapa con las paradas de este pedido (nunca las de otros clientes) y un panel con su avance,
 * el código de entrega y el repartidor. Se muestra desde que se pide, aunque nadie haya respondido.
 */
export const TrackingScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { orderId } = useRoute<any>().params as { orderId: string };
	const order = useOrderStore((s) => s.orders.find((o) => o.id === orderId));
	const biz = useClientStore((s) => (order?.businessId ? s.businesses[order.businessId] : undefined));
	const driver = useClientStore((s) => (order?.driverId ? s.drivers[order.driverId] : undefined));
	const { reload, fetchPin } = useClientActions();
	const [pin, setPin] = useState<string | null>(null);

	useEffect(() => {
		if (!order) reload(orderId).catch((err) => console.error("Error cargando el pedido:", err));
	}, [order, orderId, reload]);

	const onTheWay = order?.status === "assigned" || order?.status === "in_transit";
	const showPin = !!order && onTheWay && order.pinRequired && !order.pinReleasedAt;
	useEffect(() => {
		if (showPin) fetchPin(orderId).then(setPin).catch((err) => console.error("Error cargando el PIN:", err));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [showPin, orderId]);

	const header = <ScreenHeader title={order ? `Pedido #${shortOrderId(order.id)}` : "Pedido"} onBack={() => navigation.goBack()} />;
	if (!order) {
		return (
			<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
				{header}
				<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.xl }}>Cargando pedido…</Text>
			</View>
		);
	}

	const status = trackingStatus(order);
	const contact = (phone?: string) =>
		phone
			? {
					onCall: () => void Linking.openURL(`tel:${phone}`),
					onWhatsapp: () => void Linking.openURL(`https://wa.me/52${phone.replace(/\D/g, "").slice(-10)}`),
				}
			: undefined;

	const done = order.status === "delivered" || order.status === "cancelled";
	const pickedUp = order.status === "in_transit" || order.status === "delivered";

	// Recogido: el avance, el código de entrega y lo que haya que hacer ahora.
	const peek = (
		<View style={styles.block}>
			<View style={styles.row}>
				{status.waiting && <ActivityIndicator color={colors.clientBg} />}
				<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]}>{status.title}</Text>
			</View>
			<View style={styles.steps}>
				{[1, 2, 3, 4].map((n) => (
					<View key={n} style={[styles.step, { backgroundColor: n <= status.step ? colors.clientBg : colors.inputBg }]} />
				))}
			</View>
			<Text style={{ color: colors.textSecondaryLight }}>{status.message}</Text>
			{showPin && (
				<View style={styles.row}>
					<Text style={[styles.flex, { color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }]}>Código de entrega</Text>
					<Text style={[styles.pin, { color: colors.clientBg }]}>{pin ?? "····"}</Text>
				</View>
			)}
			{order.paymentMethod === "card" && !order.cardPaidAt && order.status === "pending" && <CardDue order={order} />}
		</View>
	);

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<MapSheet
				onBack={() => navigation.goBack()}
				peek={peek}
				footer={
					done ? (
						<PrimaryButton title="Ver detalle del pedido" onPress={() => navigation.replace("OrderDetail", { orderId })} />
					) : (
						<SecondaryButton title="Ver detalle del pedido" onPress={() => navigation.navigate("OrderDetail", { orderId })} />
					)
				}
				renderMap={(bottomInset, topInset, rightInset) => (
					<LiveRouteMap
						driverId={showsLiveRoute(order, "client") ? order.driverId : undefined}
						stops={orderRouteStops(order, "client", null)}
						bottomInset={bottomInset}
						topInset={topInset}
						rightInset={rightInset}
					/>
				)}
			>
				{!!driver && <BusinessIdentityCard icon="person" name={driver.name} subtitle="Tu repartidor" contact={contact(driver.phone)} />}
				{order.status === "accepted" && !order.driverId && <ReceivedPrompt orderId={order.id} isService={false} waiting />}

				<FormSection title="Recorrido" />
				<RouteStepper
					steps={[
						{ key: "business", label: "Recoger en", name: biz?.name ?? "Negocio", done: pickedUp },
						{ key: "delivery", label: "Entregar en", address: order.deliveryAddress, done: order.status === "delivered" },
					]}
				/>

				<BusinessIdentityCard logoUrl={biz?.logoUrl} name={biz?.name ?? "Negocio"} subtitle="Negocio" contact={contact(biz?.phone)} />

				<View style={[styles.card, { borderColor: colors.borderLight }]}>
					{order.items.map((item) => (
						<Text key={item.id} style={{ color: colors.textPrimaryLight }}>
							{lineText(item.quantity, item.productName, item.measured)}
						</Text>
					))}
					<Text style={[styles.total, { color: colors.textPrimaryLight }]}>Total {formatMoney(order.total)}</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{paymentNote(order)}</Text>
				</View>
			</MapSheet>
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	block: { gap: Spacing.sm },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	steps: { flexDirection: "row", gap: 6 },
	step: { flex: 1, height: 4, borderRadius: 2 },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: 4 },
	pin: { fontSize: 24, fontWeight: FontWeight.bold, letterSpacing: 6 },
	total: { fontWeight: FontWeight.bold, marginTop: Spacing.sm },
});
