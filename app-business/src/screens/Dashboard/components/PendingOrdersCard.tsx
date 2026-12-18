import React from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation } from "@react-navigation/native";
import {
	FontSize,
	Spacing,
	FontWeight,
	BorderRadius,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDashboardStats } from "@/hooks/useDashboardStats";
import { OrderCountdown } from "@/screens/Orders/components/OrderCountdown";
import type { OrdersTab } from "@/screens/Orders/orderUi";

export const PendingOrdersCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { pendingCount, activeCount, nextExpiry } = useDashboardStats();

	const tiles: {
		tab: OrdersTab;
		label: string;
		count: number;
		urgent: boolean;
	}[] = [
		{
			tab: "new",
			label: "Por aceptar",
			count: pendingCount,
			urgent: pendingCount > 0,
		},
		{ tab: "active", label: "En curso", count: activeCount, urgent: false },
	];

	return (
		<View style={styles.row}>
			{tiles.map((tile) => (
				<TouchableOpacity
					key={tile.tab}
					style={[
						styles.tile,
						{
							backgroundColor: tile.urgent
								? colors.warningLight
								: colors.surfaceLight,
							borderColor: tile.urgent
								? colors.warning
								: colors.borderLight,
						},
					]}
					onPress={() =>
						navigation.navigate("Pedidos", {
							tab: tile.tab,
							at: Date.now(),
						})
					}
					activeOpacity={0.7}
				>
					<Text
						style={[
							styles.label,
							{ color: colors.textSecondaryLight },
						]}
					>
						{tile.label}
					</Text>
					<Text
						style={[
							styles.count,
							{ color: colors.textPrimaryLight },
						]}
					>
						{tile.count}
					</Text>
					{tile.tab === "new" && tile.count > 0 && (
						<OrderCountdown expiresAt={nextExpiry} />
					)}
					<View style={styles.chevron} pointerEvents="none">
						<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
					</View>
				</TouchableOpacity>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		justifyContent: "space-between",
		marginTop: Spacing.xs,
		marginBottom: Spacing.md,
	},
	tile: {
		flex: 0.48,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		borderWidth: StyleSheet.hairlineWidth,
	},
	// Tarjeta pequeña: solo el «>», centrado a lo alto en el borde derecho.
	chevron: { position: "absolute", top: 0, bottom: 0, right: Spacing.sm, justifyContent: "center" },
	label: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		marginBottom: 2,
	},
	count: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
});
