import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { getOrderStatusMeta } from "@/screens/Orders/orderUi";

export const OrderStatusBadge = ({ order }: { order: Order }) => {
	const { colors } = useTheme();
	const meta = getOrderStatusMeta(order);

	return (
		<View style={[styles.badge, { backgroundColor: colors[meta.bg] }]}>
			<Ionicons name={meta.icon} size={13} color={colors[meta.fg]} />
			<Text style={[styles.label, { color: colors[meta.fg] }]}>
				{meta.label}
			</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	badge: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: 4,
		paddingHorizontal: Spacing.sm,
		paddingVertical: 3,
		borderRadius: BorderRadius.full,
	},
	label: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
});
