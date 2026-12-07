import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { getOrderStatusMeta } from "@/screens/Orders/orderUi";

export const OrderStatusBadge = ({ order }: { order: Order }) => {
	const { colors } = useTheme();
	const meta = getOrderStatusMeta(order);
	const color = colors[meta.fg];

	// Sol 5: estado como punto de color + texto, sin fondo tonal.
	return (
		<View style={styles.badge}>
			<View style={[styles.dot, { backgroundColor: color }]} />
			<Text style={[styles.label, { color }]}>{meta.label}</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	badge: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: 6,
	},
	dot: { width: 7, height: 7, borderRadius: 4 },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
