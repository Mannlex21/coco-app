import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { Ionicons } from "@expo/vector-icons";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { OrderCountdown } from "@/screens/Orders/components/OrderCountdown";
import { OrderStatusBadge } from "@/screens/Orders/components/OrderStatusBadge";
import {
	countItems,
	formatAppointment,
	formatMoney,
	formatTimeAgo,
	shortOrderId,
} from "@/screens/Orders/orderUi";
import { countOf } from "@coco/shared/utils/plural";

interface OrderCardProps {
	order: Order;
	onPress: (order: Order) => void;
}

export const OrderCard = ({ order, onPress }: OrderCardProps) => {
	const timezone = useBusinessTimezone();
	const { colors } = useTheme();
	const isNew = order.status === "pending";
	const itemCount = countItems(order);

	return (
		<TouchableOpacity
			activeOpacity={0.8}
			onPress={() => onPress(order)}
			style={[
				styles.card,
				{
					backgroundColor: colors.surfaceLight,
					borderColor: isNew ? colors.businessBg : colors.borderLight,
				},
			]}
		>
			<View style={styles.topRow}>
				<Text
					style={[styles.orderId, { color: colors.textPrimaryLight }]}
				>
					#{shortOrderId(order.id)}
				</Text>
				<OrderStatusBadge order={order} />
			</View>

			<Text
				style={[styles.client, { color: colors.textPrimaryLight }]}
				numberOfLines={1}
			>
				{order.clientName}
			</Text>

			<View style={styles.addressRow}>
				<Ionicons
					name={
						order.fulfillment === "service"
							? "calendar-outline"
							: order.fulfillment === "pickup"
								? "storefront-outline"
								: "location-outline"
					}
					size={14}
					color={colors.textSecondaryLight}
				/>
				<Text
					style={[
						styles.address,
						{ color: colors.textSecondaryLight },
					]}
					numberOfLines={1}
				>
					{order.fulfillment === "service" && order.scheduledFor
						? `Cita: ${formatAppointment(order.scheduledFor, timezone)}`
						: order.scheduledFor
							? `Encargo: ${formatAppointment(order.scheduledFor, timezone)}`
						: order.fulfillment === "pickup"
							? "Recoge en el negocio"
							: order.status === "pending"
								? "A domicilio"
								: order.deliveryAddress}
				</Text>
			</View>

			<View style={[styles.bottomRow, { borderTopColor: colors.borderLight }]}>
				<Text
					style={[styles.meta, { color: colors.textSecondaryLight }]}
				>
					{countOf(itemCount, "producto")} ·{" "}
					{formatTimeAgo(order.createdAt, undefined, timezone)}
				</Text>
				<Text
					style={[styles.total, { color: colors.textPrimaryLight }]}
				>
					{formatMoney(order.total)}
				</Text>
			</View>

			{isNew && <OrderCountdown expiresAt={order.proposedFor ? undefined : order.expiresAt} />}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
		gap: Spacing.xs,
	},
	topRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
	},
	orderId: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	client: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	addressRow: { flexDirection: "row", alignItems: "center", gap: 4 },
	address: { fontSize: FontSize.sm, flex: 1 },
	bottomRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		borderTopWidth: StyleSheet.hairlineWidth,
		marginTop: Spacing.xs,
		paddingTop: Spacing.sm,
	},
	meta: { fontSize: FontSize.sm },
	total: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
