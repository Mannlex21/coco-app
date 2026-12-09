import React from "react";
import { View, StyleSheet, ScrollView, RefreshControl } from "react-native";
import { Spacing } from "@coco/shared/config/theme";
import { useBusiness } from "@coco/shared/hooks";
import { useTheme } from "@coco/shared/hooks/useTheme";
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

export const DashboardScreen = () => {
	const { colors } = useTheme();
	const { onRefresh, loadings } = useBusiness();
	const canOrders = usePermission("orders_view");
	const canSales = usePermission("sales_view");
	const canReviews = usePermission("reviews_view");

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<DashboardHeader />

			<ScrollView
				contentContainerStyle={styles.content}
				refreshControl={
					<RefreshControl
						refreshing={loadings.refresh}
						onRefresh={onRefresh}
						colors={[colors.businessBg]}
						tintColor={colors.businessBg}
					/>
				}
			>
				<StatusCard />
				{canOrders && <PendingOrdersCard />}
				{canSales && <SummaryCards />}
				{canSales && <OrderVolumeCard />}
				{canSales && <TopProductsCard />}
				{canReviews && <RatingsCard />}
				<QuickActionsCard />
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: {
		padding: Spacing.lg,
		paddingBottom: 110,
	},
});
