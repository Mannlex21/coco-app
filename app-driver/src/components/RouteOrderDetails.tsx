import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { lineText } from "@coco/shared/core/productOptions";
import { Text } from "@coco/shared/components/Typography";
import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import { InputField } from "@coco/shared/components/InputField";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { DriverOrder } from "@/hooks/useDriverStore";
import { whatsappUrl, type MapTarget } from "@/utils/geo";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { changeFor } from "@/utils/money";
import { amountToCollect, cashToBusiness, driverShare, formatMoney } from "@/utils/orderUi";

/** Lo demás de un pedido en «Mi ruta»: cliente, negocio, productos y cobro. */
export const RouteOrderDetails = ({ order, onRoute }: { order: DriverOrder; onRoute: (target: MapTarget) => void }) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const [paid, setPaid] = useState("");
	const inFlight = order.status === "assigned" || order.status === "in_transit";
	const toCollect = amountToCollect(order);
	const change = changeFor(toCollect, parseAmount(paid));
	const contact = (phone: string, target: MapTarget) => ({
		onRoute: target.location || target.text ? () => onRoute(target) : undefined,
		onCall: phone ? () => void Linking.openURL(`tel:${phone}`) : undefined,
		onWhatsapp: phone ? () => void Linking.openURL(whatsappUrl(phone)) : undefined,
	});
	const line = (label: string, value: string, bold?: boolean) => (
		<View style={styles.line}>
			<Text style={{ color: bold ? colors.textPrimaryLight : colors.textSecondaryLight, fontWeight: bold ? FontWeight.bold : FontWeight.regular }}>
				{label}
			</Text>
			<Text style={{ color: colors.textPrimaryLight, fontWeight: bold ? FontWeight.bold : FontWeight.regular }}>{value}</Text>
		</View>
	);
	const card = [styles.card, { borderColor: colors.borderLight }];

	return (
		<>
			{inFlight && (
				<BusinessIdentityCard
					icon="person"
					name={order.clientName}
					subtitle="Cliente"
					contact={contact(order.clientPhone, { location: order.deliveryLocation, text: order.deliveryAddress })}
				>
					<Text style={{ color: colors.textPrimaryLight }}>{order.deliveryAddress}</Text>
				</BusinessIdentityCard>
			)}
			<BusinessIdentityCard
				logoUrl={order.businessLogoUrl}
				name={order.businessName}
				subtitle="Negocio"
				contact={contact(order.businessPhone, {
					location: order.businessLocation,
					text: `${order.businessName} ${order.businessAddress}`,
				})}
			>
				<Text style={{ color: colors.textPrimaryLight }}>{order.businessAddress}</Text>
				{order.status === "in_transit" && order.pinRequired && !order.pinReleasedAt && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						¿El cliente no recuerda el PIN? Llama al negocio para que lo libere y confirma sin código.
					</Text>
				)}
			</BusinessIdentityCard>

			{inFlight && (
				<View style={card}>
					{order.items.map((item) => (
						<View key={item.id}>
							<Text style={{ color: colors.textPrimaryLight }}>
								{lineText(item.quantity, item.productName, item.measured)}
							</Text>
							{item.modifiers.length > 0 && (
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{item.modifiers.map((m) => m.name).join(", ")}
								</Text>
							)}
							{!!item.note && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>“{item.note}”</Text>}
						</View>
					))}
					{!!order.notes && <Text style={{ color: colors.textSecondaryLight }}>Nota del cliente: {order.notes}</Text>}
					{!!order.driverNotes && <Text style={{ color: colors.textSecondaryLight }}>Nota para ti: {order.driverNotes}</Text>}
				</View>
			)}

			<View style={card}>
				{line("Total del pedido", formatMoney(order.total))}
				{driverShare(order) > 0 && line("Tu parte", formatMoney(driverShare(order)))}
				{driverShare(order) > 0 &&
					order.paymentMethod === "cash" &&
					line(order.cashHandedAt && inFlight ? "Pagaste al negocio" : "Entregas al negocio", formatMoney(cashToBusiness(order)))}
				{line(toCollect === 0 ? "Pagado con tarjeta: cobras" : "Cobrar en efectivo", formatMoney(toCollect), true)}
				{order.status === "in_transit" && toCollect > 0 && (
					<>
						<InputField
							money
							value={paid}
							onChangeText={setPaid}
							placeholder="Cambio: ¿con cuánto paga?"
							{...keys.last(0)}
							flush
						/>
						{paid.trim() !== "" && (
							<Text style={{ color: change === null ? colors.error : colors.success, fontWeight: FontWeight.bold }}>
								{change === null ? "No alcanza para el total" : `Cambio: ${formatMoney(change)}`}
							</Text>
						)}
					</>
				)}
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	line: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
});
