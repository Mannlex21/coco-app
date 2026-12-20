import { BusinessImage } from "@coco/shared/components/BusinessImage";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { isOffer, type DriverOrder } from "@/hooks/useDriverStore";
import {
	amountToCollect,
	countItems,
	driverShare,
	formatMoney,
	formatTimeAgo,
	isErrand,
	orderTitle,
	shortOrderId,
	cashToBusiness,
	owesCash,
} from "@/utils/orderUi";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { formatScheduled } from "@coco/shared/utils/scheduleSlots";
import { OfferInfo } from "./OfferInfo";
import { countOf } from "@coco/shared/utils/plural";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";

interface Props {
	order: DriverOrder;
	onPress: () => void;
}

export const OrderCard = ({ order, onPress }: Props) => {
	const { colors } = useTheme();
	const offer = isOffer(order);
	const items = countItems(order);
	const errand = isErrand(order);
	const { types, label: errandLabel } = useErrandTypes();
	const errandIcon = types?.find((t) => t.id === order.errandType)?.icon ?? "bag-handle-outline";

	return (
		<TouchableOpacity
			style={[
				styles.card,
				{
					backgroundColor: colors.surfaceLight,
					borderColor: offer ? colors.driverBg : colors.borderLight,
				},
			]}
			onPress={onPress}
			activeOpacity={0.7}
		>
			<View style={styles.top}>
				{errand ? (
					<View style={[styles.logo, styles.errandIcon, { backgroundColor: colors.inputBg }]}>
						<Ionicons name={errandIcon as keyof typeof Ionicons.glyphMap} size={22} color={colors.driverBg} />
					</View>
				) : (
					<BusinessImage kind="logo" uri={order.businessLogoUrl} style={styles.logo} />
				)}
				<View style={{ flex: 1 }}>
					<Text
						style={[
							styles.business,
							{ color: colors.textPrimaryLight },
						]}
						numberOfLines={1}
					>
						{orderTitle(order, errandLabel)}
					</Text>
					<Text
						style={[
							styles.meta,
							{ color: colors.textSecondaryLight },
						]}
					>
						#{shortOrderId(order.id)} ·{" "}
						{order.scheduledFor ? `Entregar el ${formatScheduled(order.scheduledFor)}` : formatTimeAgo(order.createdAt)}
					</Text>
				</View>
				<OrderStatusBadge order={order} />
			</View>

			<View style={styles.row}>
				<Ionicons
					name={errand ? "document-text-outline" : "storefront-outline"}
					size={15}
					color={colors.textSecondaryLight}
				/>
				<Text
					style={[styles.line, { color: colors.textSecondaryLight }]}
					numberOfLines={errand ? 2 : 1}
				>
					{errand
						? order.errandDescription
						: order.businessAddress || "Sin dirección"}
				</Text>
			</View>
			{/* Antes de aceptar del cliente solo se ve la zona; la dirección exacta, al aceptar. */}
			{(!offer || order.deliveryArea) && (
				<View style={styles.row}>
					<Ionicons
						name="location-outline"
						size={15}
						color={colors.textSecondaryLight}
					/>
					<Text
						style={[
							styles.line,
							{ color: colors.textSecondaryLight },
						]}
						numberOfLines={1}
					>
						{offer ? order.deliveryArea : order.deliveryAddress}
					</Text>
				</View>
			)}

			{offer && <OfferInfo order={order} />}

			<View
				style={[styles.footer, { borderTopColor: colors.borderLight }]}
			>
				<Text
					style={[styles.meta, { color: colors.textSecondaryLight }]}
				>
					{errand
						? order.myCounteroffer !== undefined
							? `Tu propuesta: ${formatMoney(order.myCounteroffer)}`
							: order.subtotal > 0
								? `Dinero: ${formatMoney(order.subtotal)}`
								: "Sin dinero de por medio"
						: countOf(items, "artículo")}
				</Text>
				<Text
					style={[styles.price, { color: colors.textPrimaryLight }]}
				>
					{offer
						? errand
							? `Tarifa ${formatMoney(order.deliveryCost)}`
							: `Tu parte ${formatMoney(driverShare(order))}`
						: order.status === "cancelled"
							? "Cancelado"
							: owesCash(order)
							? order.cashReportOpenAt
								? "En revisión"
								: order.cashHandedAt
								? "Esperando confirmación"
								: `Entregar ${formatMoney(cashToBusiness(order))}`
							: order.paymentMethod === "card" && amountToCollect(order) === 0
								? "Pagado con tarjeta"
								: `Cobrar ${formatMoney(amountToCollect(order))}`}
				</Text>
				<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: StyleSheet.hairlineWidth,
		padding: Spacing.md,
		gap: Spacing.xs,
	},
	top: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	logo: { width: 40, height: 40, borderRadius: BorderRadius.md },
	errandIcon: { alignItems: "center", justifyContent: "center" },
	business: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	meta: { fontSize: FontSize.xs },
	row: { flexDirection: "row", alignItems: "center", gap: 6 },
	line: { flex: 1, fontSize: FontSize.sm },
	footer: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		borderTopWidth: StyleSheet.hairlineWidth,
		marginTop: Spacing.xs,
		paddingTop: Spacing.sm,
	},
	price: { flex: 1, textAlign: "right", fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
