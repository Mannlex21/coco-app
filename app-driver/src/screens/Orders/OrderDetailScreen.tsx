import { useState } from "react";
import {
	View,
	Text,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	EmptyState,
	PrimaryButton,
	ScreenHeader,
} from "@coco/shared/components";
import { useDriverActions } from "@/hooks/useDriverActions";
import { isOffer, useDriverStore } from "@/hooks/useDriverStore";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { formatMoney, formatTimeAgo, shortOrderId } from "@/utils/orderUi";

const CANCELLED_BY_LABEL = {
	client: "el cliente",
	business: "el negocio",
	driver: "el repartidor",
	system: "el sistema",
} as const;

const mapsUrl = (query: string) =>
	`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const OrderDetailScreen = ({ route, navigation }: any) => {
	const { orderId } = route.params as { orderId: string };
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const order = useDriverStore((state) =>
		state.orders.find((o) => o.id === orderId),
	);
	const { acceptOffer, startDelivery, confirmDelivery, releaseOrder } =
		useDriverActions();
	const [busy, setBusy] = useState(false);

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (err: any) {
			showDialog({
				title: "No se pudo completar",
				message: err?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setBusy(false);
		}
	};

	const confirm = (
		title: string,
		message: string,
		action: () => Promise<void>,
		intent: "primary" | "error" = "primary",
	) =>
		showDialog({
			title,
			message,
			type: "options",
			intent,
			onConfirm: () => {
				run(action);
			},
		});

	if (!order) {
		return (
			<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
				<ScreenHeader
					title="Pedido"
					onBack={() => navigation.goBack()}
					fontSizeTitle={FontSize.xl}
				/>
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Pedido no disponible"
					description="Otro repartidor lo tomó o el negocio ya no lo ofrece."
				/>
			</View>
		);
	}

	const offer = isOffer(order);
	const mine = !offer; // el repartidor ya es responsable del pedido
	const owner =
		order.cancelledBy && CANCELLED_BY_LABEL[order.cancelledBy]
			? CANCELLED_BY_LABEL[order.cancelledBy]
			: null;

	const call = (phone: string) => Linking.openURL(`tel:${phone}`);
	const openMap = (query: string) =>
		Linking.openURL(mapsUrl(query)).catch(() =>
			showDialog({
				title: "No se pudo abrir el mapa",
				message: "Verifica que tengas una app de mapas.",
				intent: "error",
			}),
		);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={`Pedido #${shortOrderId(order.id)}`}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.xl },
				]}
			>
				<View style={styles.rowBetween}>
					<OrderStatusBadge order={order} />
					<Text
						style={{
							color: colors.textSecondaryLight,
							fontSize: FontSize.sm,
						}}
					>
						{formatTimeAgo(order.createdAt)}
					</Text>
				</View>

				{order.status === "cancelled" && (
					<Card colors={colors}>
						<Text style={[styles.strong, { color: colors.error }]}>
							Cancelado{owner ? ` por ${owner}` : ""}
						</Text>
						{order.cancellationReason ? (
							<Text style={{ color: colors.textSecondaryLight }}>
								{order.cancellationReason}
							</Text>
						) : null}
					</Card>
				)}

				<Card colors={colors}>
					<Text
						style={[
							styles.cardTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						RECOGER EN
					</Text>
					<Text
						style={[styles.strong, { color: colors.textPrimaryLight }]}
					>
						{order.businessName}
					</Text>
					{order.businessPhone ? (
						<LinkRow
							icon="call-outline"
							text={order.businessPhone}
							color={colors.driverBg}
							onPress={() => call(order.businessPhone)}
						/>
					) : null}
					<LinkRow
						icon="storefront-outline"
						text={order.businessAddress || "Sin dirección"}
						color={colors.textPrimaryLight}
						onPress={
							order.businessAddress
								? () =>
										openMap(
											`${order.businessName} ${order.businessAddress}`,
										)
								: undefined
						}
						action="Cómo llegar"
						actionColor={colors.driverBg}
					/>
				</Card>

				{mine ? (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							ENTREGAR A
						</Text>
						<Text
							style={[
								styles.strong,
								{ color: colors.textPrimaryLight },
							]}
						>
							{order.clientName}
						</Text>
						{order.clientPhone ? (
							<LinkRow
								icon="call-outline"
								text={order.clientPhone}
								color={colors.driverBg}
								onPress={() => call(order.clientPhone)}
							/>
						) : null}
						<LinkRow
							icon="location-outline"
							text={order.deliveryAddress}
							color={colors.textPrimaryLight}
							onPress={() => openMap(order.deliveryAddress)}
							action="Cómo llegar"
							actionColor={colors.driverBg}
						/>
					</Card>
				) : (
					<Card colors={colors}>
						<Text style={{ color: colors.textSecondaryLight }}>
							Los datos del cliente se muestran cuando aceptas el
							pedido.
						</Text>
					</Card>
				)}

				<Card colors={colors}>
					<Text
						style={[
							styles.cardTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						PRODUCTOS
					</Text>
					{order.items.length === 0 ? (
						<Text style={{ color: colors.textSecondaryLight }}>
							Cargando productos…
						</Text>
					) : (
						order.items.map((item) => (
							<View key={item.id} style={styles.itemRow}>
								<Text
									style={[
										styles.qty,
										{ color: colors.driverBg },
									]}
								>
									{item.quantity}×
								</Text>
								<View style={{ flex: 1 }}>
									<Text
										style={{
											color: colors.textPrimaryLight,
											fontSize: FontSize.md,
											fontWeight: FontWeight.medium,
										}}
									>
										{item.productName}
									</Text>
									{item.modifiers.map((m, i) => (
										<Text
											key={`${item.id}-${i}`}
											style={{
												color: colors.textSecondaryLight,
												fontSize: FontSize.sm,
											}}
										>
											+ {m.name}
										</Text>
									))}
									{item.note ? (
										<Text
											style={{
												color: colors.textPrimaryLight,
												fontSize: FontSize.sm,
												fontStyle: "italic",
											}}
										>
											“{item.note}”
										</Text>
									) : null}
								</View>
							</View>
						))
					)}
					{mine && order.notes ? (
						<View
							style={[
								styles.notes,
								{ backgroundColor: colors.backgroundLight },
							]}
						>
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.xs,
								}}
							>
								Nota del cliente
							</Text>
							<Text style={{ color: colors.textPrimaryLight }}>
								{order.notes}
							</Text>
						</View>
					) : null}
				</Card>

				<Card colors={colors}>
					{offer ? (
						<Line
							label="Tarifa de envío"
							value={formatMoney(order.deliveryCost)}
							bold
							colors={colors}
						/>
					) : (
						<>
							<Line
								label="Productos"
								value={formatMoney(order.subtotal)}
								colors={colors}
							/>
							<Line
								label="Envío"
								value={formatMoney(order.deliveryCost)}
								colors={colors}
							/>
							<Line
								label="Cobrar en efectivo"
								value={formatMoney(order.total)}
								bold
								colors={colors}
							/>
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.xs,
								}}
							>
								{order.paymentStatus === "paid"
									? "Cobrado"
									: "Se cobra al cliente al entregar."}
							</Text>
						</>
					)}
				</Card>

				{offer && (
					<PrimaryButton
						title="Aceptar pedido"
						loading={busy}
						onPress={() =>
							confirm(
								"Aceptar pedido",
								`Recogerás en ${order.businessName} y cobrarás el envío de ${formatMoney(order.deliveryCost)}. Solo puedes llevar un pedido a la vez.`,
								() => acceptOffer(order.id),
							)
						}
					/>
				)}

				{order.status === "assigned" && (
					<>
						<PrimaryButton
							title="Ya recogí el pedido · Salir a entregar"
							loading={busy}
							onPress={() =>
								confirm(
									"Salir a entregar",
									"El negocio y el cliente verán que el pedido va en camino.",
									() => startDelivery(order.id),
								)
							}
						/>
						<TouchableOpacity
							style={styles.secondary}
							disabled={busy}
							onPress={() =>
								confirm(
									"Soltar pedido",
									"El pedido volverá a quedar sin repartidor y se le avisará al negocio. ¿Seguro?",
									async () => {
										await releaseOrder(order.id);
										navigation.goBack();
									},
									"error",
								)
							}
						>
							<Text
								style={{
									color: colors.error,
									fontWeight: FontWeight.semibold,
								}}
							>
								Soltar pedido
							</Text>
						</TouchableOpacity>
					</>
				)}

				{order.status === "in_transit" && (
					<PrimaryButton
						title="Confirmar entrega"
						loading={busy}
						onPress={() =>
							confirm(
								"Confirmar entrega",
								`¿Entregaste el pedido y cobraste ${formatMoney(order.total)} en efectivo?`,
								() => confirmDelivery(order.id),
							)
						}
					/>
				)}
			</ScrollView>
		</View>
	);
};

const Card = ({ children, colors }: { children: React.ReactNode; colors: any }) => (
	<View
		style={[
			styles.card,
			{
				backgroundColor: colors.surfaceLight,
				borderColor: colors.borderLight,
			},
		]}
	>
		{children}
	</View>
);

const LinkRow = ({
	icon,
	text,
	color,
	onPress,
	action,
	actionColor,
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	text: string;
	color: string;
	onPress?: () => void;
	action?: string;
	actionColor?: string;
}) => (
	<TouchableOpacity
		style={styles.linkRow}
		onPress={onPress}
		disabled={!onPress}
		activeOpacity={0.6}
	>
		<Ionicons name={icon} size={16} color={color} />
		<Text style={{ color, fontSize: FontSize.md, flex: 1 }}>{text}</Text>
		{action && onPress ? (
			<Text
				style={{
					color: actionColor,
					fontSize: FontSize.sm,
					fontWeight: FontWeight.semibold,
				}}
			>
				{action}
			</Text>
		) : null}
	</TouchableOpacity>
);

const Line = ({
	label,
	value,
	bold,
	colors,
}: {
	label: string;
	value: string;
	bold?: boolean;
	colors: any;
}) => (
	<View style={styles.rowBetween}>
		<Text
			style={{
				color: bold ? colors.textPrimaryLight : colors.textSecondaryLight,
				fontSize: bold ? FontSize.lg : FontSize.md,
				fontWeight: bold ? FontWeight.bold : FontWeight.regular,
			}}
		>
			{label}
		</Text>
		<Text
			style={{
				color: colors.textPrimaryLight,
				fontSize: bold ? FontSize.lg : FontSize.md,
				fontWeight: bold ? FontWeight.bold : FontWeight.regular,
			}}
		>
			{value}
		</Text>
	</View>
);

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	rowBetween: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
		gap: Spacing.sm,
	},
	cardTitle: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.bold,
		letterSpacing: 0.5,
	},
	strong: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	linkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
	itemRow: { flexDirection: "row", gap: Spacing.sm },
	qty: { fontSize: FontSize.md, fontWeight: FontWeight.bold, minWidth: 28 },
	notes: {
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		gap: 2,
	},
	secondary: { alignItems: "center", padding: Spacing.md },
});
