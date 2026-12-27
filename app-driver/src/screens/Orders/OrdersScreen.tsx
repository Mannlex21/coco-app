import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useEffect, useMemo, useState } from "react";
import {
	View,
	StyleSheet,
	FlatList,
	RefreshControl,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { EmptyState } from "@coco/shared/components";
import { fetchDriverOrders } from "@/hooks/driverData";
import { useDriverActions } from "@/hooks/useDriverActions";
import {
	isActive,
	isFinished,
	isOffer,
	useDriverStore,
	type DriverOrder,
} from "@/hooks/useDriverStore";
import { OrderCard } from "@/components/OrderCard";
import { DriverCashDue } from "@/components/DriverCashDue";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";

type OrdersTab = "offers" | "active" | "history";

const TABS: {
	id: OrdersTab;
	title: string;
	matches: (order: DriverOrder) => boolean;
}[] = [
	{ id: "offers", title: "Ofertas", matches: isOffer },
	{ id: "active", title: "En curso", matches: isActive },
	{ id: "history", title: "Historial", matches: isFinished },
];

const EMPTY_COPY: Record<
	OrdersTab,
	{ title: string; description: string }
> = {
	offers: {
		title: "Sin ofertas por ahora",
		description:
			"Ponte en línea en Inicio: cuando un negocio ofrezca un pedido a repartidores independientes aparecerá aquí.",
	},
	active: {
		title: "Sin entregas en curso",
		description:
			"Los pedidos que te asignen o aceptes se mostrarán aquí hasta entregarse.",
	},
	history: {
		title: "Aún no hay historial",
		description: "Tus entregas terminadas y pedidos cancelados quedan aquí.",
	},
};

export const OrdersScreen = () => {
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const wide = useIsWide();
	const supabase = useSupabaseContext();
	const user = useAppStore((state) => state.user);
	const orders = useDriverStore((state) => state.orders);
	const loaded = useDriverStore((state) => state.loaded);
	const historyDone = useDriverStore((state) => state.historyDone);
	const { loadMoreHistory } = useDriverActions();
	// Al entrar a Pedidos: Ofertas si hay alguna esperando; si no, En curso.
	const entryTab = (): OrdersTab => (useDriverStore.getState().orders.some(isOffer) ? "offers" : "active");
	const [activeTab, setActiveTab] = useState<OrdersTab>(entryTab);
	const [refreshing, setRefreshing] = useState(false);

	useEffect(
		() => navigation.addListener("tabPress", () => setActiveTab(entryTab())),
		[navigation],
	);

	// El inicio abre una pestaña concreta con route.params.tab.
	const requestedTab: OrdersTab | undefined = route.params?.tab;
	const requestedAt: number | undefined = route.params?.at;
	useEffect(() => {
		if (requestedTab) setActiveTab(requestedTab);
	}, [requestedTab, requestedAt]);

	const byTab = useMemo(() => {
		const grouped: Record<OrdersTab, DriverOrder[]> = {
			offers: [],
			active: [],
			history: [],
		};
		for (const order of orders) {
			const tab = TABS.find((t) => t.matches(order));
			if (tab) grouped[tab.id].push(order);
		}
		return grouped;
	}, [orders]);

	const onRefresh = async () => {
		if (!user) return;
		setRefreshing(true);
		try {
			const { orders: fresh, historyDone } = await fetchDriverOrders(supabase);
			useDriverStore.getState().setOrders(fresh, historyDone);
		} catch (err) {
			console.error("Error actualizando pedidos:", err);
		} finally {
			setRefreshing(false);
		}
	};

	return (
		<View
			style={[styles.container, { backgroundColor: colors.backgroundLight }]}
		>
			<PageColumn max={PAGE.grid}>
				{/* En pantalla ancha saludo y campana están en la barra de arriba (TopNav). */}
				{wide ? <PageTitle title="Pedidos" /> : <TabHeader label="Pedidos" title="Coco Repartidor" right={<NotificationBell />} />}

				<View
					style={[styles.tabs, { borderBottomColor: colors.borderLight }]}
				>
					{TABS.map((tab) => {
						const selected = activeTab === tab.id;
						const count = byTab[tab.id].length;
						const showCount = tab.id !== "history" && count > 0;
						return (
							<TouchableOpacity
								key={tab.id}
								style={[
									styles.tabButton,
									{
										borderBottomColor: selected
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
										color: selected
											? colors.textPrimaryLight
											: colors.textSecondaryLight,
										fontWeight: selected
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
													tab.id === "offers"
														? colors.warning
														: colors.driverBg,
											},
										]}
									>
										<Text style={[styles.countText, { color: colors.textOnPrimary }]}>
											{count}
										</Text>
									</View>
								)}
							</TouchableOpacity>
						);
					})}
				</View>

				<FlatList
					// Cambiar de columnas exige montar la lista de nuevo.
					key={wide ? 2 : 1}
					numColumns={wide ? 2 : 1}
					columnWrapperStyle={wide ? styles.gridRow : undefined}
					data={byTab[activeTab]}
					ListHeaderComponent={activeTab === "history" ? <DriverCashDue /> : undefined}
					keyExtractor={(item) => item.id}
					contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
					ItemSeparatorComponent={() => (
						<View style={{ height: Spacing.sm }} />
					)}
					renderItem={({ item }) => {
						const card = (
							<OrderCard
								order={item}
								onPress={() =>
									navigation.navigate("OrderDetail", { orderId: item.id })
								}
							/>
						);
						return wide ? <View style={styles.gridCell}>{card}</View> : card;
					}}
					refreshControl={
						<RefreshControl
							refreshing={refreshing}
							onRefresh={onRefresh}
							colors={[colors.driverBg]}
						/>
					}
					onEndReachedThreshold={0.4}
					onEndReached={() => {
						if (activeTab === "history" && !historyDone) {
							loadMoreHistory().catch((err) =>
								console.error("Error cargando historial:", err),
							);
						}
					}}
					ListEmptyComponent={
						loaded ? (
							<EmptyState
								isFiltering={false}
								colors={colors}
								title={EMPTY_COPY[activeTab].title}
								description={EMPTY_COPY[activeTab].description}
							/>
						) : undefined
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
	gridRow: { gap: Spacing.sm },
	gridCell: { flex: 1, maxWidth: "49.5%" },
	listContent: {
		padding: Spacing.md,
		flexGrow: 1,
	},
});
