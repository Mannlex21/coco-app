import { useIsOwner, usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useState } from "react";
import {
	View,
	Image,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	Linking,
	TextInput,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { CASH_PAYMENT_NOTES } from "@coco/shared/constants";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import {
	useOrders,
	type OwnDriver,
} from "@coco/shared/hooks/supabase/useOrders";
import { useOrderCountdown } from "@/screens/Orders/useOrderCountdown";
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
	ServiceSlotPicker,
	ScreenHeader,
} from "@coco/shared/components";
import { OrderCountdown } from "@/screens/Orders/components/OrderCountdown";
import { OrderStatusBadge } from "@/screens/Orders/components/OrderStatusBadge";
import { CancelOrderModal } from "@/screens/Orders/components/CancelOrderModal";
import { AssignDriverModal } from "@/screens/Orders/components/AssignDriverModal";
import { RefundCard } from "@/screens/Orders/components/RefundCard";
import { ClientReportCard } from "@/screens/Orders/components/ClientReportCard";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { formatTimeIn } from "@coco/shared/utils/calendar";
import { FinalPriceModal } from "@/screens/Orders/components/FinalPriceModal";
import {
	formatAppointment,
	formatMoney,
	formatTimeAgo,
	isMissedOrder,
	shortOrderId,
} from "@/screens/Orders/orderUi";

const CANCELLED_BY_LABEL = {
	client: "el cliente",
	business: "tu negocio",
	driver: "el repartidor",
	system: "el sistema",
} as const;

export const OrderDetailScreen = ({ route, navigation }: any) => {
	const { orderId } = route.params as { orderId: string };
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const order = useOrderStore((state) =>
		state.orders.find((o) => o.id === orderId),
	);
	const {
		loadings,
		acceptOrder,
		completeOrder,
		rescheduleService,
		proposeReschedule,
		setDepositPaid,
		markNoShow,
		confirmRefund,
		reportNoShowClient,
		completeService,
		releaseDeliveryPin,
		cancelOrder,
		assignOwnDriver,
		startOwnDelivery,
		confirmOwnDelivery,
		offerToIndependents,
		releaseDriver,
		fetchOwnDrivers,
	} = useOrders();

	const [cancelVisible, setCancelVisible] = useState(false);
	const [assignVisible, setAssignVisible] = useState(false);
	const [pin, setPin] = useState("");
	const userId = useAppStore((state) => state.user?.id);
	const [rescheduleVisible, setRescheduleVisible] = useState(false);
	const [proposeVisible, setProposeVisible] = useState(false);
	const [finalPriceVisible, setFinalPriceVisible] = useState(false);
	// Con una propuesta de horario en espera el plazo original ya no corre: manda el de la propuesta.
	const remaining = useOrderCountdown(order?.proposedFor ? undefined : order?.expiresAt);
	const timezone = useBusinessTimezone();
	// Comprobante del cliente: ruta del bucket privado (o URL pública antigua) → URL firmada.
	const depositProofUrl = usePrivateMediaUrl(order?.depositPaidAt ? undefined : order?.depositProofUrl);
	const autoAssign = useAppStore(
		(state) => state.activeBusiness?.autoAssignDrivers ?? false,
	);
	// Con reparto solo propio el pedido no se ofrece a independientes. La oferta manual sirve aun con autoasignación:
	// la autoasignación solo corre al aceptar el pedido.
	const ownOnly = useAppStore(
		(state) => state.activeBusiness?.deliveryMode === "own",
	);

	// Permisos del trabajador (el dueño tiene todos); la base los vuelve a validar.
	const isOwner = useIsOwner();
	const canRespond = usePermission("orders_respond");
	const canAdvance = usePermission("orders_advance");
	const canAssign = usePermission("orders_assign");
	const canCancelOrders = usePermission("orders_cancel");
	const canDeposit = usePermission("deposit_manage");
	const canReportClient = usePermission("client_report");

	const run = async (action: () => Promise<void>) => {
		try {
			await action();
			setCancelVisible(false);
			setAssignVisible(false);
		} catch (err: any) {
			setCancelVisible(false);
			setAssignVisible(false);
			showDialog({
				title: "No se pudo completar la acción",
				message: err?.message || "Intenta de nuevo.",
				intent: "error",
			});
		}
	};

	if (!order) {
		return (
			<View
				style={[
					styles.flex,
					{ backgroundColor: colors.backgroundLight },
				]}
			>
				<ScreenHeader
					title="Pedido"
					onBack={() => navigation.goBack()}
				/>
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Pedido no encontrado"
					description="Puede que ya no esté disponible. Regresa y actualiza la lista."
				/>
			</View>
		);
	}

	const isPending = order.status === "pending";
	const offered = order.offeredCount;
	// Recoger en el negocio y las citas no llevan repartidor: las cierra el propio negocio.
	const hasDriver = order.fulfillment === "delivery";
	const isService = order.fulfillment === "service";
	const hasDeposit = isService && order.depositAmount > 0;
	// Cita confirmada cuya hora ya llegó: se puede marcar la inasistencia del cliente.
	const canMarkNoShow =
		isService &&
		order.status === "accepted" &&
		!!order.scheduledFor &&
		order.scheduledFor <= new Date();
	// Una cita solo se cierra a partir de su hora (la base lo exige en business_complete_service).
	const serviceStarted =
		!isService || (!!order.scheduledFor && order.scheduledFor <= new Date());
	const acceptedHint = !hasDriver
		? isService
			? "Atiende al cliente en la fecha acordada y, al terminar, marca la cita como realizada. Si necesitas moverla, reprográmala."
			: "Cuando el cliente recoja su pedido, márcalo como entregado."
		: [
		autoAssign ? "No hay repartidores propios disponibles." : null,
		ownOnly
			? null
			: offered > 0
				? `Ofrecido a ${offered} repartidor${offered === 1 ? "" : "es"} independiente${offered === 1 ? "" : "s"}; el primero que acepte se queda el pedido.`
				: "Aún no se ofrece a ningún repartidor independiente: solo lo reciben los que trabajan en tu municipio y en el de entrega.",
		// La autoasignación solo corre al aceptar: si no había nadie, el dueño lo asigna a mano.
		"Puedes asignarlo a uno de tus repartidores cuando esté disponible.",
	]
		.filter(Boolean)
		.join(" ");

	const missed = isMissedOrder(order);
	const expired = isPending && remaining !== null && remaining <= 0;
	// El PIN lo da el cliente al repartidor; si no lo recuerda, el negocio lo libera desde aquí.
	const pinOnTheWay =
		order.fulfillment === "delivery" &&
		!!order.driverId &&
		["assigned", "in_transit"].includes(order.status) &&
		order.pinRequired;
	const canReleasePin = pinOnTheWay && !order.pinReleasedAt;
	// Tercera forma de repartir: el propio dueño se quedó el pedido y lo entrega desde esta app.
	const isMine =
		hasDriver && !!userId && order.driverId === userId &&
		["assigned", "in_transit"].includes(order.status);
	const pinNeeded = order.pinRequired && !order.pinReleasedAt;
	const canCancel = ["pending", "accepted", "assigned"].includes(
		order.status,
	);

	return (
		<View
			style={[styles.flex, { backgroundColor: colors.backgroundLight }]}
		>
			<ScreenHeader
				title={`Pedido #${shortOrderId(order.id)}`}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<ScrollView
				contentContainerStyle={[
					styles.content,
					{
						paddingBottom: canCancel
							? 190 + insets.bottom
							: Spacing.xl,
					},
				]}
			>
				<View style={styles.statusRow}>
					<OrderStatusBadge order={order} />
					{isPending ? (
						<OrderCountdown expiresAt={order.proposedFor ? undefined : order.expiresAt} />
					) : (
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontSize: FontSize.sm,
							}}
						>
							{formatTimeAgo(order.createdAt, undefined, timezone)}
						</Text>
					)}
				</View>

				{order.status === "cancelled" && (
					<Card
						colors={colors}
						tint={missed ? colors.warningLight : colors.errorLight}
					>
						<Text
							style={[
								styles.cardTitle,
								{
									color: missed
										? colors.warning
										: colors.error,
								},
							]}
						>
							{missed
								? "NO ACEPTADO A TIEMPO"
								: `Cancelado por ${
										order.cancelledBy
											? CANCELLED_BY_LABEL[
													order.cancelledBy
												]
											: "el sistema"
									}`}
						</Text>
						{order.cancellationReason ? (
							<Text style={{ color: colors.textPrimaryLight }}>
								{order.cancellationReason}
							</Text>
						) : null}
					</Card>
				)}

				{isService && order.scheduledFor && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							CITA
						</Text>
						<Text
							style={[
								styles.strong,
								{ color: colors.textPrimaryLight },
							]}
						>
							{formatAppointment(order.scheduledFor, timezone)}
						</Text>
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontSize: FontSize.sm,
							}}
						>
							{order.servicePlace === "at_client"
								? "Vas al domicilio del cliente"
								: "El cliente va a tu negocio"}
							{order.durationMinutes
								? ` · Dura hasta ${order.durationMinutes} min`
								: ""}
						</Text>
						{order.totalIsEstimate && (
							<Text
								style={{
									color: colors.warning,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.semibold,
								}}
							>
								Precio aproximado: al terminar fijas el monto final
							</Text>
						)}
					</Card>
				)}

				{hasDeposit && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							APARTADO
						</Text>
						<Text
							style={[
								styles.strong,
								{ color: colors.textPrimaryLight },
							]}
						>
							{formatMoney(order.depositAmount)}
						</Text>
						<Text
							style={{
								color: order.depositPaidAt
									? colors.success
									: order.depositReportedAt
										? colors.businessBg
										: colors.warning,
								fontWeight: FontWeight.semibold,
							}}
						>
							{order.depositPaidAt
								? `Recibido el ${formatAppointment(order.depositPaidAt, timezone)}`
								: order.depositReportedAt
									? "El cliente avisó que ya depositó: revisa tu cuenta y confírmalo"
									: order.depositDueAt
									? `Pendiente: si no se paga antes de las ${formatTimeIn(order.depositDueAt, timezone)}, el horario se libera`
									: "Pendiente: el cliente lo paga por transferencia"}
						</Text>
						{(order.noShow || order.status !== "cancelled") && (
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.sm,
								}}
							>
								{order.noShow
									? "El cliente no asistió: el apartado se conserva."
									: "Si el cliente no asiste a su cita, el apartado se conserva."}
							</Text>
						)}
						{!!depositProofUrl && (
							<TouchableOpacity onPress={() => Linking.openURL(depositProofUrl)} activeOpacity={0.8}>
								<Image source={{ uri: depositProofUrl }} style={{ width: "100%", height: 180, borderRadius: 8 }} resizeMode="cover" />
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, marginTop: 4 }}>
									Comprobante del cliente (toca para verlo completo)
								</Text>
							</TouchableOpacity>
						)}
						{order.platformFee > 0 && (
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.sm,
								}}
							>
								Comisión de la plataforma: {formatMoney(order.platformFee)} (se suma a tu adeudo)
							</Text>
						)}
						{canDeposit && (order.status === "pending" ||
							order.status === "accepted") && (
							<TouchableOpacity
								style={[
									styles.cancelButton,
									{ borderColor: colors.businessBg },
								]}
								disabled={loadings.action}
								activeOpacity={0.8}
								onPress={() =>
									run(() =>
										setDepositPaid(
											order.id,
											!order.depositPaidAt,
										),
									)
								}
							>
								<Text
									style={{
										color: colors.businessBg,
										fontWeight: FontWeight.semibold,
									}}
								>
									{order.depositPaidAt
										? "Marcar como no recibido"
										: "Confirmar apartado recibido"}
								</Text>
							</TouchableOpacity>
						)}
					</Card>
				)}

				{canReportClient && isService && order.noShow && order.depositAmount === 0 && (
					<ClientReportCard
						order={order}
						loading={loadings.action}
						onReport={(reason, uris) => reportNoShowClient(order, reason, uris)}
					/>
				)}

				{canDeposit && isService && (
					<RefundCard
						order={order}
						loading={loadings.action}
						onConfirm={(uri) => run(() => confirmRefund(order, uri))}
					/>
				)}

				<Card colors={colors}>
					<Text
						style={[
							styles.cardTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						CLIENTE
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
						<TouchableOpacity
							style={styles.linkRow}
							onPress={() =>
								Linking.openURL(`tel:${order.clientPhone}`)
							}
						>
							<Ionicons
								name="call-outline"
								size={16}
								color={colors.businessBg}
							/>
							<Text
								style={{
									color: colors.businessBg,
									fontSize: FontSize.md,
								}}
							>
								{order.clientPhone}
							</Text>
						</TouchableOpacity>
					) : null}
					{(hasDriver || order.servicePlace === "at_client") && (
						<View style={styles.linkRow}>
							<Ionicons
								name="location-outline"
								size={16}
								color={colors.textSecondaryLight}
							/>
							<Text
								style={{
									color: colors.textPrimaryLight,
									fontSize: FontSize.md,
									flex: 1,
								}}
							>
								{order.deliveryAddress}
							</Text>
						</View>
					)}
				</Card>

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
										{ color: colors.businessBg },
									]}
								>
									{item.quantity}×
								</Text>
								<View style={styles.flex}>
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
											{m.price > 0
												? ` (${formatMoney(m.price)})`
												: ""}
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
								<Text
									style={{
										color: colors.textPrimaryLight,
										fontSize: FontSize.md,
									}}
								>
									{formatMoney(item.subtotal)}
								</Text>
							</View>
						))
					)}
					{order.notes ? (
						<View
							style={[
								styles.notes,
								{ backgroundColor: colors.warningLight },
							]}
						>
							<Ionicons
								name="chatbox-ellipses-outline"
								size={16}
								color={colors.warning}
							/>
							<Text
								style={{
									color: colors.textPrimaryLight,
									flex: 1,
								}}
							>
								{order.notes}
							</Text>
						</View>
					) : null}
				</Card>

				<Card colors={colors}>
					<AmountRow
						label="Subtotal"
						value={order.subtotal}
						colors={colors}
					/>
					<AmountRow
						label={order.freeShipping ? "Envío (gratis para el cliente)" : "Envío"}
						value={order.deliveryCost}
						colors={colors}
					/>
					<View
						style={[
							styles.divider,
							{ backgroundColor: colors.borderLight },
						]}
					/>
					<AmountRow
						label="Total"
						value={order.total}
						colors={colors}
						bold
					/>
					<Text
						style={{
							color: colors.textSecondaryLight,
							fontSize: FontSize.sm,
						}}
					>
						{order.paymentStatus === "paid"
							? "Pagado"
							: CASH_PAYMENT_NOTES[order.fulfillment]}
					</Text>
				</Card>

				{order.driverId && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							REPARTIDOR
						</Text>
						<Text
							style={[
								styles.strong,
								{ color: colors.textPrimaryLight },
							]}
						>
							{order.driverName || "Repartidor"}
						</Text>
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontSize: FontSize.sm,
							}}
						>
							{order.driverType === "independent"
								? "Repartidor independiente"
								: "Repartidor del negocio"}
						</Text>
						{canReleasePin && canAdvance && (
							<>
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									La entrega pide el PIN del cliente. Si no lo recuerda, libéralo
									para que el repartidor confirme sin código.
								</Text>
								<PrimaryButton
									title="Liberar PIN de entrega"
									loading={loadings.action}
									onPress={() =>
										showDialog({
											title: "Liberar PIN",
											message:
												"El repartidor podrá confirmar la entrega sin el PIN. Hazlo solo si el cliente confirma que recibió su pedido.",
											type: "options",
											confirmText: "Liberar",
											cancelText: "Cancelar",
											intent: "warning",
											onConfirm: () => run(() => releaseDeliveryPin(order.id)),
										})
									}
								/>
							</>
						)}
						{pinOnTheWay && order.pinReleasedAt && (
							<Text
								style={{
									color: colors.success,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.semibold,
								}}
							>
								PIN liberado: el repartidor entrega sin código.
							</Text>
						)}
					</Card>
				)}

				{isMine && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							TU ENTREGA
						</Text>
						{order.status === "assigned" ? (
							<>
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									Tú entregas este pedido. Cuando salgas, márcalo en camino.
								</Text>
								<PrimaryButton
									title="Salir a entregar"
									loading={loadings.action}
									onPress={() => run(() => startOwnDelivery(order.id))}
								/>
							</>
						) : (
							<>
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									{`Cobra ${formatMoney(order.total)} en efectivo al entregar.`}
								</Text>
								{pinNeeded && (
									<TextInput
										value={pin}
										onChangeText={(t) =>
											setPin(t.replace(/\D/g, "").slice(0, 4))
										}
										placeholder="PIN del cliente (4 dígitos)"
										placeholderTextColor={colors.textSecondaryLight}
										keyboardType="number-pad"
										maxLength={4}
										style={{
											color: colors.textPrimaryLight,
											borderColor: colors.borderLight,
											borderWidth: 1,
											borderRadius: BorderRadius.md,
											padding: Spacing.md,
											fontSize: FontSize.md,
										}}
									/>
								)}
								<PrimaryButton
									title="Confirmar entrega"
									loading={loadings.action}
									onPress={() =>
										run(async () => {
											const ok = await confirmOwnDelivery(
												order.id,
												pinNeeded ? pin : undefined,
											);
											if (!ok) {
												throw new Error(
													"El PIN no es correcto. Pídeselo de nuevo al cliente o libéralo arriba.",
												);
											}
										})
									}
								/>
							</>
						)}
					</Card>
				)}

				{order.status === "accepted" && (
					<Text
						style={{
							color: colors.textSecondaryLight,
							fontSize: FontSize.sm,
						}}
					>
						{acceptedHint}
					</Text>
				)}
			</ScrollView>

			{canCancel && (
				<View
					style={[
						styles.actionBar,
						{
							backgroundColor: colors.surfaceLight,
							borderTopColor: colors.borderLight,
							paddingBottom: Spacing.md + insets.bottom,
						},
					]}
				>
					{isPending && canRespond && (
						<PrimaryButton
							title={
								expired
									? "Pedido vencido"
									: isService
										? "Confirmar cita"
										: "Aceptar pedido"
							}
							disabled={expired || !!order.proposedFor}
							loading={loadings.action}
							onPress={() => run(() => acceptOrder(order.id))}
						/>
					)}
					<View style={styles.pairRow}>
					{canAdvance && order.status === "accepted" && !hasDriver && serviceStarted && (
						<PrimaryButton
							title={
								isService
									? "Cita realizada"
									: "Marcar como entregado"
							}
							loading={loadings.action}
							style={styles.pairItem}
							onPress={() =>
								isService
									? order.totalIsEstimate
										? setFinalPriceVisible(true)
										: run(() => completeService(order.id))
									: run(() => completeOrder(order.id))
							}
						/>
					)}
					{canAdvance && canMarkNoShow && (
						<TouchableOpacity
							style={[
								styles.cancelButton,
								styles.pairItem,
								{ borderColor: colors.error },
							]}
							onPress={() => run(() => markNoShow(order.id))}
							disabled={loadings.action}
							activeOpacity={0.8}
						>
							<Text
								style={{
									color: colors.error,
									fontWeight: FontWeight.semibold,
								}}
							>
								No asistió
							</Text>
						</TouchableOpacity>
					)}
					</View>
					{isService && !!order.proposedFor && !!order.proposalExpiresAt && (
						<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold, textAlign: "center" }}>
							{`Esperando que el cliente responda el nuevo horario (${formatAppointment(order.proposedFor, timezone)}) antes de ${formatAppointment(order.proposalExpiresAt, timezone)}. Si no responde, la cita se cancela${order.depositPaidAt || order.depositReportedAt ? " y debes devolver el apartado" : ""}.`}
						</Text>
					)}
					{isService && (
						<View style={styles.tileRow}>
							{canRespond && !order.proposedFor && (order.status === "pending" || order.status === "accepted") && (
								<ActionTile
									icon="calendar-outline"
									label="Proponer horario"
									color={colors.businessBg}
									disabled={loadings.action}
									onPress={() => setProposeVisible(true)}
								/>
							)}
							{canRespond && order.status === "accepted" && (
								<ActionTile
									icon="swap-horizontal-outline"
									label="Reprogramar"
									color={colors.businessBg}
									disabled={loadings.action}
									onPress={() => setRescheduleVisible(true)}
								/>
							)}
							{(canCancelOrders || (isPending && canRespond)) && (
								<ActionTile
									icon="close-circle-outline"
									label={isPending ? "Rechazar" : "Cancelar"}
									color={colors.error}
									disabled={loadings.action}
									onPress={() => setCancelVisible(true)}
								/>
							)}
						</View>
					)}
					{canAssign && order.status === "accepted" && hasDriver && (
						<View style={styles.assignRow}>
							<PrimaryButton
								title="Asignar repartidor propio"
								disabled={loadings.action}
								onPress={() => setAssignVisible(true)}
								style={styles.assignMain}
							/>
							{!ownOnly && (
							<TouchableOpacity
								style={[
									styles.assignAuto,
									{
										borderColor: colors.businessBg,
										backgroundColor: colors.businessLight,
									},
									loadings.action && { opacity: 0.6 },
								]}
								onPress={() =>
									run(() => offerToIndependents(order.id))
								}
								disabled={loadings.action}
								activeOpacity={0.8}
								accessibilityRole="button"
								accessibilityLabel="Ofrecer a repartidores independientes"
							>
								<Ionicons
									name="megaphone-outline"
									size={26}
									color={colors.businessBg}
								/>
							</TouchableOpacity>
							)}
						</View>
					)}
					{canAssign && order.status === "assigned" && (
						<PrimaryButton
							title="Liberar repartidor"
							loading={loadings.action}
							onPress={() => run(() => releaseDriver(order.id))}
						/>
					)}
					<View style={styles.pairRow}>
					{isOwner && canAssign && order.status === "accepted" && hasDriver && !!userId && (
						<TouchableOpacity
							style={[
								styles.cancelButton,
								styles.pairItem,
								{ borderColor: colors.businessBg },
							]}
							onPress={() => run(() => assignOwnDriver(order.id, userId))}
							disabled={loadings.action}
							activeOpacity={0.8}
						>
							<Text
								style={{
									color: colors.businessBg,
									fontWeight: FontWeight.semibold,
								}}
							>
								Lo entrego yo
							</Text>
						</TouchableOpacity>
					)}
					{!isService && (canCancelOrders || (isPending && canRespond)) && (
						<TouchableOpacity
							style={[
								styles.cancelButton,
								styles.pairItem,
								{ borderColor: colors.error },
							]}
							onPress={() => setCancelVisible(true)}
							disabled={loadings.action}
							activeOpacity={0.8}
						>
							<Text
								style={{
									color: colors.error,
									fontWeight: FontWeight.semibold,
								}}
							>
								{isPending ? "Rechazar pedido" : "Cancelar pedido"}
							</Text>
						</TouchableOpacity>
					)}
					</View>
				</View>
			)}

			<FinalPriceModal
				visible={finalPriceVisible}
				estimate={order.total}
				loading={loadings.action}
				onClose={() => setFinalPriceVisible(false)}
				onConfirm={(amount) => {
					setFinalPriceVisible(false);
					run(() => completeService(order.id, amount));
				}}
			/>
			<ServiceSlotPicker
				visible={rescheduleVisible}
				businessId={order.businessId}
				timezone={timezone}
				durationMinutes={order.durationMinutes}
				title="Reprogramar cita"
				confirmLabel="Guardar nueva fecha"
				loading={loadings.action}
				onClose={() => setRescheduleVisible(false)}
				onPick={(date) => {
					setRescheduleVisible(false);
					run(() => rescheduleService(order.id, date));
				}}
			/>
			<ServiceSlotPicker
				visible={proposeVisible}
				businessId={order.businessId}
				timezone={timezone}
				durationMinutes={order.durationMinutes}
				title="Proponer otro horario"
				confirmLabel="Enviar propuesta"
				loading={loadings.action}
				onClose={() => setProposeVisible(false)}
				onPick={(date) => {
					setProposeVisible(false);
					run(() => proposeReschedule(order.id, date));
				}}
			/>
			<CancelOrderModal
				visible={cancelVisible}
				title={isPending ? "Rechazar pedido" : "Cancelar pedido"}
				loading={loadings.action}
				onClose={() => setCancelVisible(false)}
				onConfirm={(reason) => run(() => cancelOrder(order.id, reason))}
			/>
			<AssignDriverModal
				visible={assignVisible}
				loadDrivers={fetchOwnDrivers}
				onClose={() => setAssignVisible(false)}
				onSelect={(driver: OwnDriver) =>
					run(() => assignOwnDriver(order.id, driver.id))
				}
			/>
		</View>
	);
};

const Card = ({
	children,
	colors,
	tint,
}: {
	children: React.ReactNode;
	colors: ReturnType<typeof useTheme>["colors"];
	tint?: string;
}) => (
	<View
		style={[
			styles.card,
			tint
				? { backgroundColor: tint, ...styles.cardTinted }
				: { borderBottomColor: colors.borderLight },
		]}
	>
		{children}
	</View>
);

const AmountRow = ({
	label,
	value,
	colors,
	bold,
}: {
	label: string;
	value: number;
	colors: ReturnType<typeof useTheme>["colors"];
	bold?: boolean;
}) => (
	<View style={styles.amountRow}>
		<Text
			style={{
				color: colors.textPrimaryLight,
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
			{formatMoney(value)}
		</Text>
	</View>
);

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.xs },
	statusRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
	},
	// Sol 5: secciones planas separadas por línea fina; solo los avisos llevan caja.
	card: {
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
		gap: Spacing.sm,
	},
	cardTinted: {
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		borderBottomWidth: 0,
	},
	cardTitle: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.bold,
		letterSpacing: 0.8,
	},
	strong: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	linkRow: { flexDirection: "row", alignItems: "center", gap: 6 },
	itemRow: {
		flexDirection: "row",
		gap: Spacing.sm,
		alignItems: "flex-start",
	},
	qty: { fontSize: FontSize.md, fontWeight: FontWeight.bold, minWidth: 28 },
	notes: {
		flexDirection: "row",
		gap: 8,
		padding: Spacing.sm + 2,
		borderRadius: BorderRadius.md,
	},
	amountRow: { flexDirection: "row", justifyContent: "space-between" },
	divider: { height: StyleSheet.hairlineWidth },
	actionBar: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		padding: Spacing.md,
		gap: Spacing.sm,
		borderTopWidth: StyleSheet.hairlineWidth,
	},
	assignRow: {
		flexDirection: "row",
		gap: Spacing.sm,
	},
	assignMain: { flex: 1 },
	assignAuto: {
		width: 54,
		minHeight: 54,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	tileRow: { flexDirection: "row", gap: Spacing.sm },
	pairRow: { flexDirection: "row", gap: Spacing.sm },
	pairItem: { flex: 1 },
	tile: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
		minHeight: 58,
		paddingVertical: Spacing.sm,
		paddingHorizontal: Spacing.xs,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
	cancelButton: {
		alignItems: "center",
		paddingVertical: Spacing.sm + 4,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
});

/** Acción secundaria compacta: icono y texto corto, para que varias quepan en una sola fila. */
const ActionTile = ({
	icon,
	label,
	color,
	onPress,
	disabled,
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	label: string;
	color: string;
	onPress: () => void;
	disabled?: boolean;
}) => (
	<TouchableOpacity
		style={[styles.tile, { borderColor: color }, disabled && { opacity: 0.6 }]}
		onPress={onPress}
		disabled={disabled}
		activeOpacity={0.8}
		accessibilityRole="button"
		accessibilityLabel={label}
	>
		<Ionicons name={icon} size={20} color={color} />
		<Text style={{ color, fontWeight: FontWeight.semibold, fontSize: FontSize.sm, textAlign: "center" }} numberOfLines={2}>
			{label}
		</Text>
	</TouchableOpacity>
);
