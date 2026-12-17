import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import React, { type ReactElement } from "react";
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions } from "react-native";
import { Spacing } from "@coco/shared/config/theme";
import { useBusiness } from "@coco/shared/hooks";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import {
	DashboardHeader,
	StatusCard,
	QuickActionsCard,
	TopProductsCard,
	OrderVolumeCard,
	SummaryCards,
	PendingOrdersCard,
	RatingsCard,
} from "@/screens/Dashboard/components";
import { BusinessCashDue } from "@/screens/Orders/components/BusinessCashDue";
import { FeeOfferBanner } from "@/screens/Dashboard/components/FeeOfferBanner";
import { splitColumns } from "@coco/shared/utils/splitColumns";

export const DashboardScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const { onRefresh, loadings } = useBusiness();
	const canOrders = usePermission("orders_view");
	const canSales = usePermission("sales_view");
	const canReviews = usePermission("reviews_view");
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();

	// Tarjetas en el orden de siempre; en tablet se reparten en columnas contiguas (2, o 3 si hay mucho ancho).
	const cards = [
		<StatusCard key="status" />,
		<FeeOfferBanner key="offer" />,
		canOrders && <PendingOrdersCard key="pending" />,
		canOrders && <BusinessCashDue key="cash" />,
		canSales && <SummaryCards key="summary" />,
		canSales && <OrderVolumeCard key="volume" />,
		canSales && <TopProductsCard key="top" />,
		canReviews && <RatingsCard key="ratings" />,
		<QuickActionsCard key="quick" />,
	].filter(Boolean);
	const columns = !isTablet ? 1 : width >= 1000 ? 3 : 2;
	// Peso aproximado de cada tarjeta (1 ≈ 100 px de alto); la oferta y el efectivo casi nunca se muestran y por eso no pesan.
	const parts = splitColumns(cards as ReactElement[], { status: 1.4, offer: 0, pending: 1.4, cash: 0, summary: 4.8, volume: 2.5, top: 3, ratings: 2.6, quick: 5.2 }, columns);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<DashboardHeader />

			<ScrollView
				contentContainerStyle={[styles.content, { paddingBottom: tabClearance }]}
				refreshControl={
					<RefreshControl
						refreshing={loadings.refresh}
						onRefresh={onRefresh}
						colors={[colors.businessBg]}
						tintColor={colors.businessBg}
					/>
				}
			>
				{columns === 1 ? (
					cards
				) : (
					<View style={styles.columns}>
						{parts.map((part, i) => (
							<View key={i} style={styles.column}>
								{part}
							</View>
						))}
					</View>
				)}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: {
		padding: Spacing.lg,
	},
	columns: { flexDirection: "row", gap: Spacing.md, alignItems: "flex-start" },
	column: { flex: 1 },
});
