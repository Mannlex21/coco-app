import {
	StyleSheet,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import type { DriverOrder } from "@/hooks/useDriverStore";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getStatusMeta } from "@/utils/orderUi";

export const OrderStatusBadge = ({ order }: { order: DriverOrder }) => {
	const { colors } = useTheme();
	const meta = getStatusMeta(order);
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
	badge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6 },
	dot: { width: 7, height: 7, borderRadius: 4 },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
