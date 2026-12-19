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
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { NoteButton } from "@coco/shared/components/NoteButton";
import { ContactButtons } from "@coco/shared/components/ContactButtons";
import { MapPickerSheet } from "@coco/shared/components/MapPickerSheet";
import { whatsappUrl, type MapTarget } from "@coco/shared/utils/maps";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { CASH_PAYMENT_NOTES } from "@coco/shared/constants";
import { ItemAttachments } from "./components/ItemAttachments";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import {
	useOrders,
	type OwnDriver,
} from "@coco/shared/hooks/supabase/useOrders";
import { useOrderCountdown } from "@/screens/Orders/useOrderCountdown";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	EmptyState,
	PrimaryButton,
	SecondaryButton,
	ServiceSlotPicker,
	ScreenHeader,
} from "@coco/shared/components";
import { OrderCountdown } from "@/screens/Orders/components/OrderCountdown";
import { OrderStatusBadge } from "@/screens/Orders/components/OrderStatusBadge";
import { CancelOrderModal } from "@/screens/Orders/components/CancelOrderModal";
import { AssignDriverModal, LEAST_BUSY } from "@/screens/Orders/components/AssignDriverModal";
import { DeliveryOptionsSheet, type DeliveryOption } from "@/screens/Orders/components/DeliveryOptionsSheet";
import { ReportDriverProblemSheet } from "@/screens/Orders/components/ReportDriverProblemSheet";
import { IndependentOfferSheet } from "@/screens/Orders/components/IndependentOfferSheet";
import { SearchingDriverSheet } from "@/screens/Orders/components/SearchingDriverSheet";
import { RefundCard } from "@/screens/Orders/components/RefundCard";
import { ClientReportCard } from "@/screens/Orders/components/ClientReportCard";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { formatTimeIn } from "@coco/shared/utils/calendar";
import { ChoiceSheet } from "@coco/shared/components/ChoiceSheet";
import { cashProblemChoices } from "@coco/shared/utils/cashReport";
import { FinalPriceModal } from "@/screens/Orders/components/FinalPriceModal";
import {
	cashDueFromDriver,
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
	const keys = useFormKeys();
	const isTablet = useIsTablet();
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
		confirmCash,
		reportCashProblem,
		cancelOrder,
		assignOwnDriver,
		startOwnDelivery,
		confirmOwnDelivery,
		offerToIndependents,
		assignLeastBusyDriver,
		reportTransitProblem,
		respondCancelRequest,
		releaseDriver,
		fetchOwnDrivers,
	} = useOrders();

	const [cancelVisible, setCancelVisible] = useState(false);
	const [cashReportVisible, setCashReportVisible] = useState(false);
	const [assignVisible, setAssignVisible] = useState(false);
	const [pin, setPin] = useState("");
	const userId = useAppStore((state) => state.user?.id);
	const [rescheduleVisible, setRescheduleVisible] = useState(false);
	const [proposeVisible, setProposeVisible] = useState(false);
	const [finalPriceVisible, setFinalPriceVisible] = useState(false);
	const [deliveryVisible, setDeliveryVisible] = useState(false);
	const [ownVisible, setOwnVisible] = useState(false);
	const [reportVisible, setReportVisible] = useState(false);
	const [offerVisible, setOfferVisible] = useState(false);
	const [searchingVisible, setSearchingVisible] = useState(false);
	const [routeTo, setRouteTo] = useState<MapTarget | null>(null);
	const [barHeight, setBarHeight] = useState(0);
	// Con una propuesta de horario en espera el plazo original ya no corre: manda el de la propuesta.
	const remaining = useOrderCountdown(order?.proposedFor ? undefined : order?.expiresAt);
	// Espera de la oferta a independientes y tiempo para poder reportar al repartidor en camino.
	const searchRemaining = useOrderCountdown(order?.offerUntil);
	const reportRemaining = useOrderCountdown(order?.reportAvailableAt);
	const timezone = useBusinessTimezone();
	// Comprobante del cliente: ruta del bucket privado (o URL pública antigua) → URL firmada.
	const depositProofUrl = usePrivateMediaUrl(order?.depositPaidAt ? undefined : order?.depositProofUrl);
	// Archivo o receta que adjuntó el cliente (se borra días después de cerrar el pedido).
	const attachmentUrl = usePrivateMediaUrl(order?.attachmentPath);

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
	// Buscando repartidor independiente: la oferta sigue vigente.
	const searching = order.status === "accepted" && searchRemaining !== null && searchRemaining > 0;
	// Recoger en el negocio y las citas no llevan repartidor: las cierra el propio negocio.
	const hasDriver = order.fulfillment === "delivery";
	const isService = order.fulfillment === "service";
	// Citas: apartado. Encargos (entrega programada): anticipo.
	const hasDeposit = order.depositAmount > 0;
	const depositWord = isService ? "apartado" : "anticipo";
	// Cita confirmada cuya hora ya llegó: se puede marcar la inasistencia del cliente.
	const canMarkNoShow =
		isService &&
		order.status === "accepted" &&
		!!order.scheduledFor &&
		// 10 minutos de tolerancia (la base lo exige).
		order.scheduledFor.getTime() + 10 * 60_000 <= Date.now();
	// Una cita solo se cierra a partir de su hora (la base lo exige en business_complete_service).
	const serviceStarted =
		!isService || (!!order.scheduledFor && order.scheduledFor <= new Date());
	const acceptedHint = !hasDriver
		? isService
			? "Atiende al cliente en la fecha acordada y, al terminar, marca la cita como realizada. Si necesitas moverla, reprográmala."
			: "Cuando el cliente recoja su pedido, márcalo como entregado."
		: searching
			? "Buscando repartidor independiente. Mientras dura la espera no puedes repartirlo de otra forma."
			: offered > 0
				? "Ningún repartidor independiente aceptó a tiempo. Puedes ofrecerlo de nuevo (con otro precio si usas tarifas propias) o repartirlo de otra forma."
				: "Elige cómo repartirlo: tú mismo, uno de tus repartidores o un repartidor independiente.";

	const missed = isMissedOrder(order);
	const searchClock = (() => {
		const total = Math.max(Math.ceil((searchRemaining ?? 0) / 1000), 0);
		return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
	})();
	const expired = isPending && remaining !== null && remaining <= 0;
	// El PIN lo da el cliente al repartidor; si no lo recuerda, el negocio lo libera desde aquí.
	const pinOnTheWay =
		order.fulfillment === "delivery" &&
		!!order.driverId &&
		["assigned", "in_transit"].includes(order.status) &&
		order.pinRequired;
	// El PIN solo se pide al entregar: se libera únicamente con el pedido en camino.
	const cashDue = cashDueFromDriver(order);
	const canReleasePin =
		pinOnTheWay && !order.pinReleasedAt && order.status === "in_transit";
	// Tercera forma de repartir: el propio dueño se quedó el pedido y lo entrega desde esta app.
	const isMine =
		hasDriver && !!userId && order.driverId === userId &&
		["assigned", "in_transit"].includes(order.status);
	const pinNeeded = order.pinRequired && !order.pinReleasedAt;
	const canCancel = ["pending", "accepted", "assigned"].includes(
		order.status,
	);

	// Botones de la barra de abajo. Cancelar va con texto en tablet y como ícono en móvil; al lado,
	// «Repartir» abre la hoja con las formas de repartir el pedido.
	const canOffer = canAssign && order.status === "accepted" && hasDriver;
	const showCancel =
		canCancel && !isService && (canCancelOrders || (isPending && canRespond));
	const cancelButton = (iconOnly: boolean) =>
		showCancel ? (
			<TouchableOpacity
							style={[
								styles.cancelButton,
								iconOnly ? styles.iconOnly : styles.pairItem,
								{
									borderColor: colors.error,
									backgroundColor: colors.surfaceLight,
								},
							]}
							onPress={() => setCancelVisible(true)}
							disabled={loadings.action}
							activeOpacity={0.8}
							accessibilityRole="button"
							accessibilityLabel={isPending ? "Rechazar pedido" : "Cancelar pedido"}
						>
							{!iconOnly ? (
								<Text
									style={{
										color: colors.error,
										fontWeight: FontWeight.semibold,
									}}
								>
									{isPending ? "Rechazar pedido" : "Cancelar pedido"}
								</Text>
							) : (
								<Ionicons name="close" size={24} color={colors.error} />
							)}
			</TouchableOpacity>
		) : null;
	// En celular no caben «Liberar pedido» y «Salir a entregar»: un botón abre la hoja con las dos.
	const ownInSheet = !isTablet && isMine && canAssign && order.status === "assigned";
	const ownOptions: DeliveryOption[] = [
		{
			id: "start",
			icon: "bicycle-outline",
			label: "Salir a entregar",
			description: "Marca el pedido en camino.",
			onSelect: () => run(() => startOwnDelivery(order.id)),
		},
		{
			id: "release",
			icon: "swap-horizontal-outline",
			label: "Liberar pedido",
			description: "Ya no lo entregas tú: podrás repartirlo de otra forma.",
			onSelect: () => run(() => releaseDriver(order.id)),
		},
	];
	const deliveryOptions: DeliveryOption[] = [
		...(isOwner && !!userId
			? [
					{
						id: "own",
						icon: "bicycle-outline" as const,
						label: "Lo entrego yo",
						description: "Tú llevas el pedido al cliente desde esta app.",
						onSelect: () => run(() => assignOwnDriver(order.id, userId)),
					},
				]
			: []),
		{
			id: "assign",
			icon: "person-add-outline",
			label: "Asignar repartidor propio",
			description: "Elige a uno de tus repartidores.",
			onSelect: () => setAssignVisible(true),
		},
		{
			id: "announce",
			icon: "megaphone-outline" as const,
			label: "Anunciar entrega",
			description: "Ofreces el envío a repartidores independientes de tu zona: lo pactado con el cliente o más.",
			onSelect: () => setOfferVisible(true),
		},
	];

	// El repartidor no entrega: solo con el pedido en camino y un repartidor que no sea el propio dueño.
	const canReportCash = cashDue > 0 && canAdvance && !order.cashReportOpenAt;
	const canReportDriver =
		order.status === "in_transit" &&
		hasDriver &&
		!!order.driverId &&
		!isMine &&
		order.driverType === "independent" &&
		!!order.reportAvailableAt &&
		(canAssign || canCancelOrders);
	// Antes de que pase la entrega esperada más la gracia el botón espera, con la cuenta regresiva.
	const reportWait = reportRemaining !== null && reportRemaining > 0 ? reportRemaining : 0;
	const reportWaitText = (() => {
		const total = Math.ceil(reportWait / 1000);
		return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
	})();

	// Todos los botones de acción flotan abajo; la barra existe si hay al menos uno.
	const hasBar =
		(cashDue > 0 && canAdvance && !order.cashReportOpenAt) ||
		canCancel ||
		isMine ||
		(canReleasePin && canAdvance);

	return (
		<View
			style={[styles.flex, { backgroundColor: colors.backgroundLight }]}
		>
			<ScreenHeader
				title={`Pedido #${shortOrderId(order.id)}`}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
				rightActions={
					canReportDriver || canReportCash ? (
						<TouchableOpacity
							style={[
								styles.headerButton,
								{ backgroundColor: colors.inputBg, opacity: canReportDriver && reportWait > 0 ? 0.6 : 1 },
								(isTablet || (canReportDriver && reportWait > 0)) && styles.headerButtonWide,
							]}
							disabled={loadings.action || (canReportDriver && reportWait > 0)}
							onPress={() => (canReportDriver ? setReportVisible(true) : setCashReportVisible(true))}
							accessibilityRole="button"
							accessibilityLabel={canReportDriver && reportWait > 0 ? `Reportar un problema en ${reportWaitText}` : "Reportar un problema"}
							hitSlop={8}
						>
							<Ionicons
								name="flag-outline"
								size={20}
								color={colors.textPrimaryLight}
							/>
							{(isTablet || (canReportDriver && reportWait > 0)) && (
								<Text
									style={{
										color: colors.textPrimaryLight,
										fontWeight: FontWeight.semibold,
									}}
								>
									{canReportDriver && reportWait > 0
										? isTablet
											? `Reportar un problema en ${reportWaitText}`
											: reportWaitText
										: "Reportar un problema"}
								</Text>
							)}
						</TouchableOpacity>
					) : undefined
				}
			/>

			<ScrollView
				contentContainerStyle={[
					styles.content,
					{
						// Aire bajo el último dato: la barra flotante de botones o la del sistema (tablet).
						paddingBottom: hasBar
							? barHeight + Spacing.xl
							: insets.bottom + Spacing.xl * 2,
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

				{canCancelOrders && !!order.cancelRequestedAt && ["accepted", "assigned", "in_transit"].includes(order.status) && (
					<View style={{ gap: Spacing.sm }}>
						<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold, textAlign: "center" }}>
							El cliente pide cancelar este pedido.
						</Text>
						<View style={styles.pairRow}>
							<SecondaryButton title="Rechazar" style={styles.pairPrimary} onPress={() => run(() => respondCancelRequest(order.id, false))} />
							<PrimaryButton title="Aceptar cancelación" style={{ ...styles.pairPrimary, backgroundColor: colors.error }} onPress={() => run(() => respondCancelRequest(order.id, true))} />
						</View>
					</View>
				)}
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

				{!isService && order.scheduledFor && (
					<Card colors={colors}>
						<Text style={[styles.cardTitle, { color: colors.textSecondaryLight }]}>ENCARGO</Text>
						<Text style={[styles.strong, { color: colors.textPrimaryLight }]}>
							{formatAppointment(order.scheduledFor, timezone)}
						</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							{order.fulfillment === "pickup" ? "El cliente lo recoge en esa fecha" : "Entrégalo en esa fecha"}
						</Text>
					</Card>
				)}

				{/* Pedidos de apps anteriores: un solo archivo para todo el pedido. */}
				{!!order.attachmentPath && !order.items.some((i) => i.attachmentPaths.length) && (
					<Card colors={colors}>
						<Text style={[styles.cardTitle, { color: colors.textSecondaryLight }]}>ARCHIVO DEL CLIENTE</Text>
						{attachmentUrl ? (
							<TouchableOpacity onPress={() => Linking.openURL(attachmentUrl)} accessibilityRole="button">
								<Text style={{ color: colors.businessBg, fontWeight: FontWeight.semibold }}>Ver archivo o receta</Text>
							</TouchableOpacity>
						) : (
							<Text style={{ color: colors.textSecondaryLight }}>Cargando archivo…</Text>
						)}
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
							Si no se lee bien o no es válido, cancela el pedido y escribe el motivo.
						</Text>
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
							{depositWord.toUpperCase()}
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
									? `Pendiente: si no se paga antes de las ${formatTimeIn(order.depositDueAt, timezone)}, ${isService ? "el horario se libera" : "el encargo se cancela"}`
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
									: isService
										? "Si el cliente no asiste a su cita, el apartado se conserva."
										: "Al entregar solo se cobra el resto."}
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
					</Card>
				)}

				{canReportClient && isService && order.noShow && order.depositAmount === 0 && (
					<ClientReportCard
						order={order}
						loading={loadings.action}
						onReport={(reason, uris) => reportNoShowClient(order, reason, uris)}
					/>
				)}

				{canDeposit && (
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
					{/* La dirección y el teléfono del cliente se muestran al aceptar. */}
					{isPending && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Verás su teléfono y dirección al aceptar.
						</Text>
					)}
					{!isPending && (hasDriver || order.servicePlace === "at_client") && (
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{order.deliveryAddress}</Text>
					)}
					{!isPending && <ContactButtons
						role="business"
						onRoute={
							hasDriver || order.servicePlace === "at_client"
								? () => setRouteTo({ location: order.deliveryLocation, text: order.deliveryAddress })
								: undefined
						}
						onCall={order.clientPhone ? () => Linking.openURL(`tel:${order.clientPhone}`) : undefined}
						onWhatsapp={order.clientPhone ? () => Linking.openURL(whatsappUrl(order.clientPhone!)) : undefined}
					/>}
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
									<NoteButton title={`Instrucciones: ${item.productName}`} value={item.note ?? ""} />
									<ItemAttachments item={item} />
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
					<NoteButton title="Notas del pedido" value={order.notes ?? ""} />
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
					{!isService && hasDeposit && !!order.depositPaidAt && (
						<AmountRow label="Anticipo pagado" value={-order.depositAmount} colors={colors} />
					)}
					<AmountRow
						label="Total"
						value={order.total}
						colors={colors}
						bold
					/>
					{order.driverType === "independent" && order.driverFee > 0 && (
						<>
							<View
								style={[
									styles.divider,
									{ backgroundColor: colors.borderLight },
								]}
							/>
							<AmountRow
								label="Tarifa del repartidor (se la queda)"
								value={order.driverFee}
								colors={colors}
							/>
							{order.driverFeeExtra > 0 && (
								<AmountRow
									label="Incluye extra que pusiste tú"
									value={order.driverFeeExtra}
									colors={colors}
								/>
							)}
							<AmountRow
								label="Recibirás del repartidor"
								value={Math.max(0, order.total - order.driverFee)}
								colors={colors}
								bold
							/>
							{order.driverFee > order.total && (
								<AmountRow
									label="Le debes al repartidor"
									value={order.driverFee - order.total}
									colors={colors}
									bold
								/>
							)}
						</>
					)}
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
						{cashDue > 0 && (
							<Text
								style={{
									color: order.cashHandedAt ? colors.success : colors.warning,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.semibold,
								}}
							>
								{order.cashReportOpenAt
									? "Hay un reporte de dinero abierto. El administrador lo está revisando."
									: order.cashHandedAt
										? `El repartidor dice que ya te entregó ${formatMoney(cashDue)}. Confirma cuando lo tengas.`
										: `Te debe ${formatMoney(cashDue)} en efectivo (lo cobrado menos su tarifa).`}
							</Text>
						)}
						{order.driverPhone ? (
							<ContactButtons
								role="business"
								onCall={() => Linking.openURL(`tel:${order.driverPhone}`)}
								onWhatsapp={() => Linking.openURL(whatsappUrl(order.driverPhone!))}
							/>
						) : null}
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
										{...keys.last(0)}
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

			{hasBar && (
				<View
					style={[
						styles.actionBar,
						// Fondo propio: los botones principales no flotan sobre el contenido que pasa por debajo.
						{ backgroundColor: colors.backgroundLight, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
						{
							paddingBottom: insets.bottom + Spacing.sm,
						},
					]}
					onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
				>
					{cashDue > 0 && canAdvance && !order.cashReportOpenAt && (
						<PrimaryButton
							title="Recibí el efectivo"
							loading={loadings.action}
							style={isTablet ? styles.cashButton : undefined}
							onPress={() =>
								showDialog({
									title: "Confirmar efectivo",
									message: `¿Recibiste ${formatMoney(cashDue)} en efectivo del repartidor? Esto cierra la cuenta de este pedido.`,
									type: "options",
									confirmText: "Sí, lo recibí",
									cancelText: "Cancelar",
									intent: "primary",
									onConfirm: () => run(() => confirmCash([order.id])),
								})
							}
						/>
					)}
					{hasDeposit && canDeposit && (order.status === "pending" ||
						order.status === "accepted") && (
						<TouchableOpacity
							style={[
								styles.cancelButton,
							styles.barItem,
								{
								borderColor: colors.businessBg,
								backgroundColor: colors.surfaceLight,
							},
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
									: `Confirmar ${depositWord} recibido`}
							</Text>
						</TouchableOpacity>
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
								{
									borderColor: colors.error,
									backgroundColor: colors.surfaceLight,
								},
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
					{canOffer && searching && (
						<View style={[styles.searchClock, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
							<Ionicons name="timer-outline" size={16} color={colors.textSecondaryLight} />
							<Text style={{ fontSize: FontSize.sm, color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
								Quedan {searchClock}
							</Text>
						</View>
					)}
					<View style={styles.pairRow}>
					{cancelButton(!isTablet)}
					{canAssign && order.status === "assigned" && !ownInSheet && (isMine ? (
						<SecondaryButton
							title="Liberar pedido"
							disabled={loadings.action}
							style={styles.pairPrimary}
							onPress={() => run(() => releaseDriver(order.id))}
						/>
					) : (
						<PrimaryButton
							title="Liberar repartidor"
							loading={loadings.action}
							style={styles.pairPrimary}
							onPress={() => run(() => releaseDriver(order.id))}
						/>
					))}
					{canOffer && !searching && (
						<PrimaryButton
							title="Repartir"
							disabled={loadings.action}
							style={styles.pairPrimary}
							onPress={() => setDeliveryVisible(true)}
						/>
					)}
					{canOffer && searching && (
						<PrimaryButton
							title="Buscando repartidor"
							style={styles.pairPrimary}
							onPress={() => setSearchingVisible(true)}
						/>
					)}
					{isPending && canRespond && (
						<PrimaryButton
							title={
								expired
									? "Pedido vencido"
									: isService
										? "Confirmar cita"
										: "Aceptar pedido"
							}
							style={styles.pairPrimary}
							disabled={expired || !!order.proposedFor}
							loading={loadings.action}
							onPress={() => run(() => acceptOrder(order.id))}
						/>
					)}
					{canReleasePin && canAdvance && (() => {
						const releasePin = () =>
							showDialog({
								title: "Liberar PIN",
								message:
									"El repartidor podrá confirmar la entrega sin el PIN. Hazlo solo si el cliente confirma que recibió su pedido.",
								type: "options",
								confirmText: "Liberar",
								cancelText: "Cancelar",
								intent: "warning",
								onConfirm: () => run(() => releaseDeliveryPin(order.id)),
							});
						return isMine ? (
							<SecondaryButton title="Liberar PIN" disabled={loadings.action} style={styles.pairPrimary} onPress={releasePin} />
						) : (
							<PrimaryButton title="Liberar PIN" loading={loadings.action} style={styles.pairPrimary} onPress={releasePin} />
						);
					})()}
					{ownInSheet && (
						<PrimaryButton
							title="Entregar pedido"
							loading={loadings.action}
							style={styles.pairPrimary}
							onPress={() => setOwnVisible(true)}
						/>
					)}
					{isMine && order.status === "assigned" && !ownInSheet && (
						<PrimaryButton
							title="Salir a entregar"
							loading={loadings.action}
							style={styles.pairPrimary}
							onPress={() => run(() => startOwnDelivery(order.id))}
						/>
					)}
					{isMine && order.status === "in_transit" && (
						<PrimaryButton
							title="Confirmar entrega"
							loading={loadings.action}
							style={styles.pairPrimary}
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
					)}
					</View>
				</View>
			)}

			<ChoiceSheet
				visible={cashReportVisible}
				title="¿Qué problema hay con el efectivo?"
				choices={cashProblemChoices("business")}
				notePlaceholder="Cuéntale al administrador (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel="Enviar reporte"
				onCancel={() => setCashReportVisible(false)}
				onConfirm={(kind, note) => {
					setCashReportVisible(false);
					run(async () => {
						await reportCashProblem(order.id, kind, note || undefined);
						showDialog({
							title: "Reporte enviado",
							message: "El administrador revisará el caso y les avisará. Mientras tanto no se puede confirmar el efectivo.",
							intent: "success",
						});
					});
				}}
			/>
			<ReportDriverProblemSheet
				visible={reportVisible}
				canRelease={canAssign}
				canCancel={canCancelOrders}
				loading={loadings.action}
				onClose={() => setReportVisible(false)}
				onConfirm={(kind, action, note) => {
					setReportVisible(false);
					run(async () => {
						await reportTransitProblem(order.id, kind, action, note || undefined);
						showDialog({
							title: action === "release" ? "Pedido liberado" : "Pedido cancelado",
							message:
								action === "release"
									? "Ya puedes enviarlo de nuevo: reparte el pedido con otro repartidor."
									: "El cliente y el repartidor ya fueron avisados.",
							intent: "success",
						});
					});
				}}
			/>
			<DeliveryOptionsSheet
				visible={deliveryVisible}
				options={deliveryOptions}
				onClose={() => setDeliveryVisible(false)}
			/>
			<DeliveryOptionsSheet
				visible={ownVisible}
				title="Tu entrega"
				options={ownOptions}
				onClose={() => setOwnVisible(false)}
			/>
			<MapPickerSheet
				target={routeTo}
				onClose={() => setRouteTo(null)}
				onOpen={(url) =>
					Linking.openURL(url).catch(() =>
						showDialog({
							title: "No se pudo abrir el mapa",
							message: "Verifica que tengas una app de mapas.",
							intent: "error",
						}),
					)
				}
			/>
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
				loading={loadings.action}
				onClose={() => setAssignVisible(false)}
				onAssign={(choice) =>
					run(async () => {
						if (choice === LEAST_BUSY) await assignLeastBusyDriver(order.id);
						else await assignOwnDriver(order.id, choice);
						setAssignVisible(false);
					})
				}
			/>
			<IndependentOfferSheet
				visible={offerVisible}
				defaultPrice={order.driverFee}
				agreedPrice={order.driverFee - order.driverFeeExtra}
				loading={loadings.action}
				onClose={() => setOfferVisible(false)}
				onOffer={(price) =>
					run(async () => {
						await offerToIndependents(order.id, price);
						setOfferVisible(false);
					})
				}
			/>
			<SearchingDriverSheet
				visible={searchingVisible && searching}
				remainingMs={searchRemaining ?? 0}
				offeredCount={offered}
				price={order.driverFee}
				onClose={() => setSearchingVisible(false)}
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
				: {
						backgroundColor: colors.surfaceLight,
						borderColor: colors.borderLight,
					},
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
	cashButton: { width: 260 },
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md },
	statusRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
	},
	// Mismas tarjetas que en app-driver: fondo de superficie y borde fino.
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
		gap: Spacing.sm,
	},
	cardTinted: {
		borderWidth: 0,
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
	amountRow: { flexDirection: "row", justifyContent: "space-between" },
	divider: { height: StyleSheet.hairlineWidth },
	actionBar: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		// Mismo aire (8) entre botones, arriba y abajo.
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.sm,
		gap: Spacing.sm,
		alignItems: "center",
	},
	tileRow: { flexDirection: "row", gap: Spacing.sm, width: "100%", maxWidth: 420 },
	pairRow: { flexDirection: "row", justifyContent: "center", alignSelf: "center", gap: Spacing.sm, width: "100%", maxWidth: 420 },
	headerButton: {
		height: 44,
		width: 44,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
		flexDirection: "row",
		gap: 8,
	},
	headerButtonWide: { width: "auto", paddingHorizontal: Spacing.md },
	iconOnly: { width: 48, minHeight: 48, justifyContent: "center" },
	pairItem: { flex: 1 },
	pairPrimary: { flex: 1, width: "auto" },
	barItem: { width: "100%", maxWidth: 420 },
	searchClock: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.xs,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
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
}) => {
	const { colors } = useTheme();
	return (
	<TouchableOpacity
		style={[
			styles.tile,
			{ borderColor: color, backgroundColor: colors.surfaceLight },
			disabled && { opacity: 0.6 },
		]}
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
};
