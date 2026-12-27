import { DashboardHeader } from "@/screens/Dashboard/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useEffect, useMemo, useState } from "react";
import {
	View,
	StyleSheet,
	FlatList,
	RefreshControl,
	ActivityIndicator,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrders } from "@coco/shared/hooks/supabase/useOrders";
import {
	FontSize,
	FontWeight,
	Spacing,
	BorderRadius,
} from "@coco/shared/config/theme";
import { EmptyState } from "@coco/shared/components";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { OrderCard } from "@/screens/Orders/components/OrderCard";
import { NoDriversNotice } from "@/components/NoDriversNotice";
import { BusinessCashDue } from "@/screens/Orders/components/BusinessCashDue";
import { ORDER_TABS, type OrdersTab } from "@/screens/Orders/orderUi";

const EMPTY_COPY: Record<OrdersTab, { title: string; description: string }> = {
	missed: {
		title: "Sin pedidos perdidos",
		description:
			"Aquí verás los pedidos que vencieron sin que los aceptaras a tiempo.",
	},
	new: {
		title: "Sin pedidos nuevos",
		description:
			"Cuando un cliente haga un pedido aparecerá aquí al instante.",
	},
	active: {
		title: "Sin pedidos en curso",
		description:
			"Los pedidos que aceptes se mostrarán aquí hasta entregarse.",
	},
	history: {
		title: "Aún no hay historial",
		description: "Los pedidos entregados y cancelados se guardan aquí.",
	},
};

export const OrdersScreen = () => {
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const wide = useIsWide();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const { orders, loadings, error, onRefresh } = useOrders();
	const route = useRoute<any>();
	const [activeTab, setActiveTab] = useState<OrdersTab>("new");

	// El dashboard abre una pestaña concreta con route.params.tab.
	const requestedTab: OrdersTab | undefined = route.params?.tab;
	const requestedAt: number | undefined = route.params?.at;
	useEffect(() => {
		if (requestedTab) setActiveTab(requestedTab);
	}, [requestedTab, requestedAt]);

	const ordersByTab = useMemo(() => {
		const grouped: Record<OrdersTab, Order[]> = {
			new: [],
			active: [],
			missed: [],
			history: [],
		};
		for (const order of orders) {
			if (order.fulfillment === "service") continue; // las citas van en la agenda
			const tab = ORDER_TABS.find((t) => t.matches(order));
			if (tab) grouped[tab.id].push(order);
		}
		return grouped;
	}, [orders]);

	const visibleOrders = ordersByTab[activeTab];
	const isInitialLoad =
		loadings.fetch && !loadings.refresh && orders.length === 0;

	return (
		<View
			style={[
				styles.container,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			{/* En pantalla ancha el negocio y la campana están en la barra de arriba (TopNav). */}
			{!wide && <DashboardHeader label="Pedidos" />}
			<PageColumn max={PAGE.grid}>
			{wide && <PageTitle title="Pedidos" />}

			<View
				style={[styles.tabs, { borderBottomColor: colors.borderLight }]}
			>
				{ORDER_TABS.map((tab) => {
					const active = activeTab === tab.id;
					const count = ordersByTab[tab.id].length;
					const showCount =
						(tab.id === "new" || tab.id === "active") && count > 0;
					return (
						<TouchableOpacity
							key={tab.id}
							style={[
								styles.tabButton,
								{
									borderBottomColor: active
										? colors.textPrimaryLight
										: colors.backgroundLight,
								},
							]}
							onPress={() => setActiveTab(tab.id)}
							activeOpacity={0.8}
						>
							<Text
								numberOfLines={1}
								style={{
									fontSize: FontSize.sm,
									color: active
										? colors.textPrimaryLight
										: colors.textSecondaryLight,
									fontWeight: active
										? FontWeight.bold
										: FontWeight.medium,
								}}
							>
								{tab.title}
							</Text>
							{showCount && (
								<View
									style={[
										styles.countBubble,
										{
											backgroundColor:
												tab.id === "new"
													? colors.warning
													: colors.businessBg,
										},
									]}
								>
									<Text
										style={[
											styles.countText,
											{ color: colors.textOnPrimary },
										]}
									>
										{count}
									</Text>
								</View>
							)}
						</TouchableOpacity>
					);
				})}
			</View>

			<NoDriversNotice style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm }} />

			{error && orders.length === 0 ? (
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="No se pudieron cargar los pedidos"
					description={`${error}\nDesliza hacia abajo para reintentar.`}
				/>
			) : null}

			<FlatList
				// Cambiar de columnas exige montar la lista de nuevo.
				key={wide ? 2 : 1}
				numColumns={wide ? 2 : 1}
				columnWrapperStyle={wide ? styles.row : undefined}
				data={visibleOrders}
				ListHeaderComponent={activeTab === "history" ? <BusinessCashDue /> : undefined}
				keyExtractor={(item) => item.id}
				contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
				ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
				renderItem={({ item }) => {
					const card = (
						<OrderCard
							order={item}
							onPress={(order) =>
								navigation.navigate("OrderDetail", {
									orderId: order.id,
								})
							}
						/>
					);
					return wide ? <View style={styles.half}>{card}</View> : card;
				}}
				refreshControl={
					<RefreshControl
						refreshing={loadings.refresh}
						onRefresh={onRefresh}
						colors={[colors.businessBg]}
					/>
				}
				ListEmptyComponent={
					isInitialLoad ? (
						<View style={styles.loader}>
							<ActivityIndicator
								size="large"
								color={colors.businessBg}
							/>
						</View>
					) : error ? undefined : (
						<EmptyState
							isFiltering={false}
							colors={colors}
							title={EMPTY_COPY[activeTab].title}
							description={EMPTY_COPY[activeTab].description}
						/>
					)
				}
			/>
			</PageColumn>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	header: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
	title: { fontSize: FontSize.title, fontWeight: FontWeight.black },
	subtitle: { fontSize: FontSize.sm, marginTop: 2 },
	tabs: {
		flexDirection: "row",
		paddingHorizontal: Spacing.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	tabButton: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		paddingVertical: Spacing.sm + 2,
		borderBottomWidth: 2,
	},
	countBubble: {
		minWidth: 20,
		height: 20,
		borderRadius: BorderRadius.full,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 5,
	},
	countText: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.bold,
	},
	row: { gap: Spacing.sm },
	half: { flex: 1, maxWidth: "49.5%" },
	listContent: {
		padding: Spacing.md,
		flexGrow: 1,
	},
	loader: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		minHeight: 200,
	},
});
