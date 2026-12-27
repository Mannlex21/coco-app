import { useEffect, useMemo, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { EmptyState, ScreenHeader } from "@coco/shared/components";
import { MapPickerSheet } from "@coco/shared/components/MapPickerSheet";
import { MapSheet } from "@coco/shared/components/MapSheet";
import { LiveRouteMap } from "@coco/shared/components/OrderTrackingMap";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { RouteStepper } from "@coco/shared/components/order/RouteStepper";
import { Text } from "@coco/shared/components/Typography";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { RouteOrderCard, STOP_LABEL } from "@/components/RouteOrderCard";
import { RouteOrderDetails } from "@/components/RouteOrderDetails";
import { useDriverStore, type DriverOrder } from "@/hooks/useDriverStore";
import { useMyLocation } from "@/hooks/useMyLocation";
import type { MapTarget } from "@/utils/geo";
import { shortOrderId } from "@/utils/orderUi";
import { buildRoute, isOnRoute, type RouteStop } from "@/utils/route";

/** «Mi ruta»: el mapa con las paradas de todos los pedidos en curso y, abajo, un panel que se desliza con cada pedido. */
export const RouteScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const driverId = useAppStore((state) => state.user?.id);
	const orders = useDriverStore((state) => state.orders);
	const { location, locate } = useMyLocation();

	// Los colores siguen al pedido (por antigüedad), no a su lugar en la ruta: así no cambian al avanzar.
	const onRoute = useMemo(
		() => orders.filter(isOnRoute).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
		[orders],
	);
	const palette = [colors.driverBg, colors.businessBg, colors.clientBg, colors.warning];
	const colorOf = (orderId: string) => palette[onRoute.findIndex((o) => o.id === orderId) % palette.length];

	// El orden se recalcula al cambiar un pedido (no con cada movimiento, para que la lista no salte).
	const progress = onRoute.map((o) => `${o.id}:${o.status}:${o.cashHandedAt ? 1 : 0}`).join();
	useEffect(() => {
		void locate();
	}, [locate, progress]);
	const stops = useMemo(
		() => buildRoute(onRoute, location).map((stop, i) => ({ ...stop, number: i + 1 })),
		[onRoute, location],
	);
	const sorted = [...onRoute].sort((a, b) => {
		const first = (id: string) => stops.find((s) => s.orderId === id)?.number ?? Infinity;
		return first(a.id) - first(b.id);
	});

	const [routeTo, setRouteTo] = useState<MapTarget | null>(null);
	const open = (url: string) =>
		Linking.openURL(url).catch(() =>
			showDialog({ title: "No se pudo abrir el mapa", message: "Verifica que tengas una app de mapas.", intent: "error" }),
		);

	const firstStop = (orderId: string) => stops.find((s) => s.orderId === orderId);
	const cardProps = (order: DriverOrder) => ({
		order,
		stop: firstStop(order.id),
		totalStops: stops.length,
		color: colorOf(order.id),
		onRoute: setRouteTo,
		onDetail: () => navigation.navigate("OrderDetail", { orderId: order.id }),
		named: sorted.length > 1,
	});

	// Las paradas ya hechas van primero, con palomita; las pendientes, en el orden sugerido.
	const step = (stop: RouteStop, done: boolean) => {
		const order = onRoute.find((o) => o.id === stop.orderId)!;
		return {
			key: `${stop.orderId}:${stop.type}`,
			label: STOP_LABEL[stop.type],
			name: stop.type === "delivery" ? order.clientName : order.businessName,
			address: stop.address,
			done,
			extra: (
				<View style={styles.tag}>
					<View style={[styles.dot, { backgroundColor: colorOf(order.id) }]} />
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{order.businessName} · #{shortOrderId(order.id)}
					</Text>
				</View>
			),
		};
	};
	const done = onRoute
		.filter((o) => o.status !== "assigned")
		.flatMap((o) => {
			const pickup: RouteStop = { orderId: o.id, type: "pickup", address: o.businessAddress };
			const delivery: RouteStop = { orderId: o.id, type: "delivery", address: o.deliveryAddress };
			return o.status === "delivered" ? [pickup, delivery] : [pickup];
		});
	const steps = [...done.map((s) => step(s, true)), ...stops.map((s) => step(s, false))];

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			{sorted.length === 0 ? (
				<>
					<ScreenHeader title="Mi ruta" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
					<EmptyState isFiltering={false} colors={colors} title="Sin pedidos en curso" description="Cuando aceptes un pedido verás aquí tu ruta." />
				</>
			) : (
				<RouteOrderCard {...cardProps(sorted[0])}>
					{(body, bar) => (
						<MapSheet
							onBack={() => navigation.goBack()}
							peek={body}
							footer={bar}
							renderMap={(bottomInset, topInset, rightInset) => (
								<LiveRouteMap
									driverId={driverId}
									bottomInset={bottomInset}
									topInset={topInset}
									rightInset={rightInset}
									stops={stops.map((s) => ({
										place: s.type === "delivery" ? "client" : "place",
										done: false,
										location: s.location ?? null,
										color: colorOf(s.orderId),
									}))}
								/>
							)}
						>
							<FormSection title="Paradas" />
							<RouteStepper steps={steps} selected={stops[0] && `${stops[0].orderId}:${stops[0].type}`} />
							{sorted.map((order, i) => (
								<View key={order.id} style={styles.order}>
									<View style={styles.tag}>
										<View style={[styles.dot, { backgroundColor: colorOf(order.id) }]} />
										<Text style={[styles.orderTitle, { color: colors.textPrimaryLight }]}>
											{order.businessName} · #{shortOrderId(order.id)}
										</Text>
									</View>
									{/* El pedido que toca ya tiene su botón arriba. */}
									{i > 0 && <RouteOrderCard {...cardProps(order)} />}
									<RouteOrderDetails order={order} onRoute={setRouteTo} />
								</View>
							))}
						</MapSheet>
					)}
				</RouteOrderCard>
			)}
			<MapPickerSheet target={routeTo} onClose={() => setRouteTo(null)} onOpen={open} />
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	tag: { flexDirection: "row", alignItems: "center", gap: 6 },
	dot: { width: 10, height: 10, borderRadius: 5 },
	order: { gap: Spacing.md },
	orderTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
