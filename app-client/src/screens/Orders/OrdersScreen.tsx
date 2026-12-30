import { lineText } from "@coco/shared/core/productOptions";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useMemo, useState } from "react";
import {
	FlatList,
	RefreshControl,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Order } from "@coco/shared/core/entities";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { isTrackable } from "@/utils/tracking";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { CartBar } from "@/components/CartBar";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useClientStore } from "@/hooks/useClientStore";
import { useClientActions } from "@/hooks/clientOrders";
import { canReorder, useReorder } from "@/hooks/useReorder";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { formatAppointment, formatDateTime, formatMoney, isActiveOrder, shortOrderId } from "@/utils/orderUi";

type Tab = "active" | "history";

export const OrdersScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const wide = useIsWide();
	const isTablet = useIsTablet();
	const navigation = useNavigation<any>();
	const orders = useOrderStore((s) => s.orders);
	const businesses = useClientStore((s) => s.businesses);
	const loaded = useClientStore((s) => s.loaded);
	const { reload } = useClientActions();
	const { reorder, busy: reordering } = useReorder();
	const [tab, setTab] = useState<Tab>("active");
	const { label: errandLabel } = useErrandTypes();
	const [refreshing, setRefreshing] = useState(false);

	const visible = useMemo(
		() =>
			orders.filter((o) => {
				// Un pago con tarjeta que se abandonó al confirmar nunca llegó al negocio: no es un pedido.
				if (o.kind === "business" && o.paymentMethod === "card" && !o.cardPaidAt && o.status === "cancelled") return false;
				return tab === "active" ? isActiveOrder(o) : !isActiveOrder(o);
			}),
		[orders, tab],
	);

	const refresh = async () => {
		setRefreshing(true);
		try {
			await Promise.all(orders.filter(isActiveOrder).map((o) => reload(o.id)));
		} catch (err) {
			console.error("Error recargando pedidos:", err);
		} finally {
			setRefreshing(false);
		}
	};

	const renderItem = ({ item }: { item: Order }) => {
		const biz = businesses[item.businessId];
		const isErrand = item.kind === "errand";
		const when =
			item.scheduledFor
				? formatAppointment(item.scheduledFor, biz?.timezone)
				: formatDateTime(item.createdAt);
		return (
			<TouchableOpacity
				style={[styles.card, wide && styles.half, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
				onPress={() => navigation.navigate(isTrackable(item) ? "Tracking" : "OrderDetail", { orderId: item.id })}
				activeOpacity={0.8}
			>
				<View style={styles.top}>
					<Text style={[styles.biz, { color: colors.textPrimaryLight }]} numberOfLines={1}>
						{isErrand ? errandLabel(item.errandType) : (biz?.name ?? "Pedido")}
					</Text>
					<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{formatMoney(item.total)}</Text>
				</View>
				<OrderStatusBadge order={item} />
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
					{isErrand ? item.errandDescription : item.items.map((i) => (i.measured ? lineText(i.quantity, i.productName, i.measured) : `${i.quantity}× ${i.productName}`)).join(", ")}
				</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					{item.fulfillment === "service" ? "Cita · " : item.scheduledFor ? "Encargo · " : ""}
					{when} · #{shortOrderId(item.id)}
				</Text>
				{canReorder(item) && <SecondaryButton title="Volver a pedir" disabled={reordering} onPress={() => void reorder(item)} style={wide ? styles.reorder : undefined} />}
			</TouchableOpacity>
		);
	};

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<PageColumn max={PAGE.split}>
			{wide ? (
				<PageTitle title="Mis pedidos" />
			) : (
				<TabHeader
					label="Mis pedidos"
					title="Coco"
					right={
						<>
							<NotificationBell />
							{isTablet && <CartBar variant="header" />}
						</>
					}
				/>
			)}
			<View style={[styles.tabs, wide && [styles.tabsWide, { borderBottomColor: colors.borderLight }]]}>
				{(["active", "history"] as const).map((t) => (
					<TouchableOpacity
						key={t}
						onPress={() => setTab(t)}
						style={[styles.tab, { borderBottomColor: tab === t ? colors.textPrimaryLight : wide ? "transparent" : colors.backgroundLight }]}
					>
						<Text style={{ color: tab === t ? colors.textPrimaryLight : colors.textSecondaryLight, fontWeight: tab === t ? FontWeight.bold : FontWeight.medium }}>
							{t === "active" ? "En curso" : "Historial"}
						</Text>
					</TouchableOpacity>
				))}
			</View>
			<FlatList
				// Dos columnas en pantalla ancha; la lista no admite cambiarlas sin volver a montarse.
				key={wide ? 2 : 1}
				numColumns={wide ? 2 : 1}
				columnWrapperStyle={wide ? styles.gridRow : undefined}
				data={visible}
				keyExtractor={(o) => o.id}
				renderItem={renderItem}
				contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
				refreshControl={
					<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.clientBg]} tintColor={colors.clientBg} />
				}
				ListEmptyComponent={
					loaded ? (
						<EmptyState
							isFiltering={false}
							colors={colors}
							title={tab === "active" ? "No tienes pedidos en curso" : "Aún no hay historial"}
							description={tab === "active" ? "Cuando hagas un pedido o una cita lo verás aquí." : "Tus pedidos terminados aparecerán aquí."}
						/>
					) : undefined
				}
			/>
			</PageColumn>
			<CartBar variant="floating" />
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
	tabs: { flexDirection: "row", gap: Spacing.lg, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
	tab: { paddingVertical: Spacing.sm, borderBottomWidth: 2 },
	list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
	tabsWide: { marginHorizontal: Spacing.lg, paddingHorizontal: 0, borderBottomWidth: 1 },
	gridRow: { gap: Spacing.md },
	// Con una sola tarjeta en el último renglón, no se estira a todo el ancho.
	half: { flex: 1, maxWidth: "49.5%" },
	reorder: { alignSelf: "flex-end", minWidth: 150 },
	card: { padding: Spacing.md, gap: Spacing.xs, borderWidth: 1, borderRadius: BorderRadius.lg },
	top: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
	biz: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
