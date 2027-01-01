import { OrderStatusCard } from "@coco/shared/components/order/OrderStatusCard";
import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import { OrderColumns } from "@coco/shared/components/order/OrderColumns";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { OrderItemsCard } from "@coco/shared/components/order/OrderItemsCard";
import { RouteCard } from "@coco/shared/components/order/RouteCard";
import { cashReturnPending, orderRouteStops, showsLiveRoute } from "@coco/shared/utils/orderRoute";
import { InputField } from "@coco/shared/components/InputField";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { ActionBar } from "@coco/shared/components/ActionBar";
import { NoticeBar } from "@coco/shared/components/NoticeBar";
import { useNoDrivers } from "@/hooks/useNoDrivers";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { useIsOwner, usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { View, Image, StyleSheet, ScrollView, TouchableOpacity, Linking } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { NoteButton } from "@coco/shared/components/NoteButton";
import { MapPickerSheet } from "@coco/shared/components/MapPickerSheet";
import { OrderTrackingMap, RouteSnapshotMap } from "@coco/shared/components/OrderTrackingMap";
import { whatsappUrl, type MapTarget } from "@coco/shared/utils/maps";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { paymentNote } from "@coco/shared/constants";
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
	// En pantalla ancha los botones van bajo el resumen de pago.
	const wide = useIsWide();
	const order = useOrderStore((state) =>
		state.orders.find((o) => o.id === orderId),
	);
	const business = useBusinessStore((state) => state.businesses.find((b) => b.id === order?.businessId));
	// Un aviso puede ser de otro de tus negocios: se cambia a ese, que es del que se cargan los pedidos.
	const supabase = useSupabaseContext();
	const hasBusinesses = useBusinessStore((state) => state.businesses.length > 0);
	useEffect(() => {
		if (!hasBusinesses || useOrderStore.getState().orders.some((o) => o.id === orderId)) return;
		supabase
			.from("orders")
			.select("business_id")
			.eq("id", orderId)
			.maybeSingle()
			.then(({ data }) => {
				const other = useBusinessStore.getState().businesses.find((b) => b.id === data?.business_id);
				const { activeBusiness, setActiveBusiness } = useAppStore.getState();
				if (other && other.id !== activeBusiness?.id) setActiveBusiness(other);
			});
	}, [supabase, orderId, hasBusinesses]);
	const {
		loadings,
		acceptOrder,
		completeOrder,
		markReady,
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
	const notice = useNotice();
	const [pinMissing, setPinMissing] = useState(false);
	const userId = useAppStore((state) => state.user?.id);
	const [rescheduleVisible, setRescheduleVisible] = useState(false);
	const [proposeVisible, setProposeVisible] = useState(false);
	const [finalPriceVisible, setFinalPriceVisible] = useState(false);
	const [deliveryVisible, setDeliveryVisible] = useState(false);
	const [reportVisible, setReportVisible] = useState(false);
	const [offerVisible, setOfferVisible] = useState(false);
	const [searchingVisible, setSearchingVisible] = useState(false);
	const [routeTo, setRouteTo] = useState<MapTarget | null>(null);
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

	// Pedido a domicilio que todavía no tiene quién lo lleve: avisar si no hay nadie en línea.
	const toSend =
		order?.fulfillment === "delivery" &&
		(order.status === "pending" || (order.status === "accepted" && !order.driverId));
	const noDrivers = useNoDrivers(toSend ? order.businessId : undefined, order?.id);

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
	// El cliente se contacta mientras el pedido sigue en curso (ya aceptado y sin entregar).
	const clientReachable = order.status === "accepted" || order.status === "ready" || order.status === "assigned" || order.status === "in_transit";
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
			: order.status === "ready"
				? "El cliente ya recibió el aviso. Cuando recoja su pedido, márcalo como entregado."
				: "Cuando esté listo, márcalo: le avisamos al cliente que puede pasar por él."
		: searching
			? "Buscando repartidor independiente. Mientras dura la espera no puedes repartirlo de otra forma."
			: offered > 0
				? "Ningún repartidor independiente aceptó a tiempo. Puedes ofrecerlo de nuevo (con otro precio si usas tarifas propias) o repartirlo de otra forma."
				: "Elige cómo repartirlo: tú mismo, uno de tus repartidores o un repartidor independiente.";

	const missed = isMissedOrder(order);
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
	const canCancel = ["pending", "accepted", "ready", "assigned"].includes(
		order.status,
	);

	// Barra de abajo: un botón principal (el siguiente paso) y el resto en «⋯».
	const canOffer = canAssign && order.status === "accepted" && hasDriver;
	const releasePin = () =>
		showDialog({
			title: "Liberar PIN",
			message:
				"Te haces responsable de esta entrega: el repartidor podrá confirmarla sin el PIN. Libéralo solo si el cliente te confirma que recibió su pedido.",
			type: "options",
			confirmText: "Liberar",
			cancelText: "Cancelar",
			intent: "warning",
			onConfirm: () => run(() => releaseDeliveryPin(order.id)),
		});
	// Avanzar el pedido se pregunta antes: el botón principal se toca fácil sin querer.
	const ask = (title: string, message: string, confirmText: string, action: () => Promise<void>) =>
		showDialog({
			title,
			message,
			type: "options",
			confirmText,
			cancelText: "Volver",
			intent: "primary",
			onConfirm: () => run(action),
		});
	// Los dos cambian dinero o quitan el pedido a alguien: se preguntan antes.
	const releaseLabel = isMine ? "Liberar pedido" : "Liberar repartidor";
	const release = () =>
		showDialog({
			title: releaseLabel,
			message: `${order.cashHandedAt ? "El repartidor marcó que ya te pagó por adelantado: si recibiste el dinero, tendrás que devolverlo. " : ""}El pedido queda sin repartidor y tendrás que repartirlo de nuevo.`,
			type: "options",
			confirmText: "Liberar",
			cancelText: "Volver",
			intent: "warning",
			onConfirm: () => run(() => releaseDriver(order.id)),
		});
	const noShow = () =>
		showDialog({
			title: "El cliente no asistió",
			message: `La cita se cancela${order.depositPaidAt ? " y conservas el apartado" : ""}. No se puede deshacer.`,
			type: "options",
			confirmText: "No asistió",
			cancelText: "Volver",
			intent: "warning",
			onConfirm: () => run(() => markNoShow(order.id)),
		});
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

	const actionBar = hasBar && (() => {
		const cash = cashDue > 0 && canAdvance && !order.cashReportOpenAt;
		const loading = loadings.action;
		const primary = cash
			? {
					title: "Recibí el efectivo",
					loading,
					onPress: () =>
						showDialog({
							title: "Confirmar efectivo",
							message: `¿Recibiste ${formatMoney(cashDue)} en efectivo del repartidor? Esto cierra la cuenta de este pedido.`,
							type: "options",
							confirmText: "Sí, lo recibí",
							cancelText: "Cancelar",
							intent: "primary",
							onConfirm: () => run(() => confirmCash([order.id])),
						}),
				}
			: isPending && canRespond
				? {
						title: expired ? "Pedido vencido" : isService ? "Confirmar cita" : "Aceptar pedido",
						disabled: expired || !!order.proposedFor,
						loading,
						onPress: () =>
							noDrivers
								? showDialog({
										title: "No hay repartidores disponibles",
										message:
											"Acepta solo si puedes enviarlo. Si no sale a tiempo, el pedido se cancela y puede contar como cancelación tuya.",
										type: "options",
										confirmText: "Aceptar pedido",
										cancelText: "Volver",
										intent: "warning",
										onConfirm: () => run(() => acceptOrder(order.id)),
									})
								: ask(
										isService ? "Confirmar cita" : "Aceptar pedido",
										isService
											? "El cliente verá su cita como confirmada."
											: hasDriver
												? "El cliente verá que aceptaste su pedido."
												: "El cliente verá que ya estás preparando su pedido.",
										isService ? "Sí, confirmar" : "Sí, aceptar",
										() => acceptOrder(order.id),
									),
					}
				: isMine && order.status === "in_transit"
					? {
							title: "Confirmar entrega",
							loading,
							onPress: () =>
								pinNeeded && pin.length < 4
									? (setPinMissing(true), notice.show("error", "Escribe el PIN de 4 dígitos"))
									: ask("Confirmar entrega", "¿Entregaste el pedido y recibiste el pago?", "Sí, entregado", async () => {
										const ok = await confirmOwnDelivery(order.id, pinNeeded ? pin : undefined);
										if (!ok) throw new Error("El PIN no es correcto. Pídeselo de nuevo al cliente o libéralo arriba.");
									}),
						}
					: isMine && order.status === "assigned"
						? {
								title: "Salir a entregar",
								loading,
								onPress: () =>
									ask("Salir a entregar", "El cliente verá que su pedido va en camino.", "Sí, salir", () => startOwnDelivery(order.id)),
							}
						: canReleasePin && canAdvance
							? { title: "Liberar PIN", loading, onPress: releasePin }
							: canOffer
								? searching
									? { title: "Buscando repartidor", onPress: () => setSearchingVisible(true) }
									: { title: "Repartir", disabled: loading, onPress: () => setDeliveryVisible(true) }
								: canAdvance && (order.status === "accepted" || order.status === "ready") && !hasDriver && serviceStarted
									? {
											title: isService ? "Cita realizada" : order.status === "ready" ? "Marcar entregado" : "Marcar listo",
											loading,
											onPress: () =>
												isService
													? order.totalIsEstimate
														? setFinalPriceVisible(true)
														: ask("Cita realizada", "La cita se cierra como realizada. No se puede deshacer.", "Sí, realizada", () => completeService(order.id))
													: order.status === "ready"
														? ask("Marcar entregado", "¿El cliente ya recogió y pagó su pedido? No se puede deshacer.", "Sí, entregado", () => completeOrder(order.id))
														: ask("Marcar listo", "Le avisaremos al cliente que ya puede pasar a recogerlo.", "Sí, está listo", () => markReady(order.id)),
										}
									: undefined;

		return (
			<ActionBar
				embedded={wide}
				notice={notice}
				// En pantalla ancha el total ya está en el resumen de al lado; el efectivo por recibir no.
				amount={
					wide && !cash
						? undefined
						: cash
						? { label: "Efectivo por recibir", value: formatMoney(cashDue) }
						: { label: order.totalIsEstimate ? "Total estimado" : "Total", value: formatMoney(order.total) }
				}
				deadline={isPending && !order.proposedFor ? order.expiresAt : searching ? order.offerUntil : undefined}
				primary={primary}
				actions={[
					isMine && order.status === "in_transit" && canReleasePin && canAdvance && { label: "Liberar PIN", onPress: releasePin },
					canAssign && order.status === "assigned" && { label: releaseLabel, onPress: release },
					hasDeposit && canDeposit && ["pending", "accepted", "ready"].includes(order.status) && {
						label: order.depositPaidAt ? "Marcar como no recibido" : `Confirmar ${depositWord} recibido`,
						disabled: loading,
						onPress: () => run(() => setDepositPaid(order.id, !order.depositPaidAt)),
					},
					isService && canRespond && !order.proposedFor && (order.status === "pending" || order.status === "accepted") && {
						label: "Proponer horario",
						onPress: () => setProposeVisible(true),
					},
					isService && canRespond && order.status === "accepted" && { label: "Reprogramar", onPress: () => setRescheduleVisible(true) },
					canAdvance && canMarkNoShow && { label: "No asistió", negative: true, onPress: noShow },
					canCancel && (canCancelOrders || (isPending && canRespond)) && {
						label: isPending ? "Rechazar pedido" : "Cancelar pedido",
						negative: true,
						onPress: () => setCancelVisible(true),
					},
				]}
			>
				{isService && !!order.proposedFor && !!order.proposalExpiresAt && (
					<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold, textAlign: "center" }}>
						{`Esperando que el cliente responda el nuevo horario (${formatAppointment(order.proposedFor, timezone)}) antes de ${formatAppointment(order.proposalExpiresAt, timezone)}. Si no responde, la cita se cancela${order.depositPaidAt || order.depositReportedAt ? " y debes devolver el apartado" : ""}.`}
					</Text>
				)}
			</ActionBar>
		);
	})();

	return (
		<SoftKeyboardAvoidingView
			style={[styles.flex, { backgroundColor: colors.backgroundLight }]}
			>
			<PageColumn max={PAGE.split}>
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
						// La barra de botones va debajo, no encima: solo sin ella se deja libre la del sistema.
						paddingBottom: hasBar ? Spacing.md : insets.bottom + Spacing.lg,
					},
				]}
			>
				{noDrivers && (
					<NoticeBar
						icon="bicycle-outline"
						accent={colors.warning}
						text="No hay repartidores disponibles"
						onPress={() =>
							showDialog({
								title: "Sin repartidores disponibles",
								message: "Ni tus repartidores ni un independiente que cubra esta dirección están disponibles ahora.",
								intent: "warning",
							})
						}
					/>
				)}

				<OrderStatusCard
					badge={<OrderStatusBadge order={order} />}
					meta={
						isPending ? (
							<OrderCountdown expiresAt={order.proposedFor ? undefined : order.expiresAt} />
						) : (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{formatTimeAgo(order.createdAt, undefined, timezone)}</Text>
						)
					}
				>
					{order.status === "cancelled" && (
						<>
							<Text style={[styles.strong, { color: missed ? colors.warning : colors.error }]}>
								{missed ? "No aceptado a tiempo" : `Cancelado por ${order.cancelledBy ? CANCELLED_BY_LABEL[order.cancelledBy] : "el sistema"}`}
							</Text>
							{order.cancellationReason ? <Text style={{ color: colors.textPrimaryLight }}>{order.cancellationReason}</Text> : null}
						</>
					)}
				</OrderStatusCard>

				{canCancelOrders && !!order.cancelRequestedAt && ["accepted", "ready", "assigned", "in_transit"].includes(order.status) && (
					<View style={{ gap: Spacing.sm }}>
						<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold, textAlign: "center" }}>
							El cliente pide cancelar este pedido.
						</Text>
						<Text style={{ color: colors.textSecondaryLight, textAlign: "center" }}>
							Si aceptas, cuenta como cancelación tuya (entra en tus gratis del mes).
						</Text>
						<View style={styles.pairRow}>
							<SecondaryButton title="Rechazar" style={styles.pairPrimary} onPress={() => run(() => respondCancelRequest(order.id, false))} />
							<PrimaryButton title="Aceptar cancelación" style={{ ...styles.pairPrimary, backgroundColor: colors.error }} onPress={() => run(() => respondCancelRequest(order.id, true))} />
						</View>
					</View>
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

				<OrderColumns
					footer={wide ? actionBar : undefined}
				left={<>
				<BusinessIdentityCard logoUrl={business?.logoUrl} name={business?.name ?? "Tu negocio"} subtitle="Tu negocio" />
				{/* Sus botones solo mientras dura el pedido; ya entregado o cancelado queda solo la tarjeta. */}
				<BusinessIdentityCard
					icon="person"
					name={order.clientName}
					subtitle="Cliente"
					contact={
						clientReachable
							? {
									onRoute: hasDriver || order.servicePlace === "at_client" ? () => setRouteTo({ location: order.deliveryLocation, text: order.deliveryAddress }) : undefined,
									onCall: order.clientPhone ? () => Linking.openURL(`tel:${order.clientPhone}`) : undefined,
									onWhatsapp: order.clientPhone ? () => Linking.openURL(whatsappUrl(order.clientPhone!)) : undefined,
								}
							: undefined
					}
				>
					{isPending && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Verás su teléfono y dirección al aceptar.</Text>}
					{!hasDriver && !isPending && order.servicePlace === "at_client" && <Text style={{ color: colors.textPrimaryLight }}>{order.deliveryAddress}</Text>}
				</BusinessIdentityCard>
				{/* Desde que un repartidor acepta y hasta el historial. */}
				{!!order.driverId && (
					<BusinessIdentityCard
						icon="bicycle"
						name={order.driverName || "Repartidor"}
						subtitle={order.driverType === "independent" ? "Repartidor independiente" : "Repartidor del negocio"}
						contact={
							order.driverPhone
								? {
										onCall: () => Linking.openURL(`tel:${order.driverPhone}`),
										onWhatsapp: () => Linking.openURL(whatsappUrl(order.driverPhone!)),
									}
								: undefined
						}
					>
						{cashDue > 0 && (
							<Text style={{ color: order.cashHandedAt ? colors.success : colors.warning, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
								{order.cashReportOpenAt
									? "Hay un reporte de dinero abierto. El administrador lo está revisando."
									: order.cashHandedAt
										? `El repartidor dice que ya te ${order.status === "delivered" ? "entregó" : "pagó por adelantado"} ${formatMoney(cashDue)}. Confirma cuando lo tengas.${order.status === "delivered" ? "" : " Si cancelas o cambias de repartidor, tendrás que devolvérselo."}`
										: `Te debe ${formatMoney(cashDue)} en efectivo (lo cobrado menos su tarifa).`}
							</Text>
						)}
						{canReleasePin && canAdvance && (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								La entrega pide el PIN del cliente. Si no lo recuerda, libéralo para que el repartidor confirme sin código.
							</Text>
						)}
						{pinOnTheWay && order.pinReleasedAt && (
							<Text style={{ color: colors.success, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
								PIN liberado: el repartidor entrega sin código.
							</Text>
						)}
					</BusinessIdentityCard>
				)}
				{hasDriver && (
					<RouteCard
						steps={[
							{ key: "pickup", label: "Recoger en", address: business?.address, done: order.status === "in_transit" || order.status === "delivered" },
							{ key: "client", label: "Entregar a", address: isPending ? undefined : order.deliveryAddress, done: order.status === "delivered" },
						]}
					>
						{showsLiveRoute(order, "business") && (
							<OrderTrackingMap driverId={order.driverId!} stops={orderRouteStops(order, "business", business?.location)} />
						)}
						{order.status === "delivered" && !cashReturnPending(order) && !!order.routeSnapshot && <RouteSnapshotMap snapshot={order.routeSnapshot} />}
					</RouteCard>
				)}

				</>}
				right={<>
				<OrderItemsCard
					alcohol={order.hasAlcohol}
					items={order.items.map((item) => ({
						id: item.id,
						quantity: item.quantity,
						name: item.productName,
						measured: item.measured,
						price: formatMoney(item.subtotal),
						modifiers: item.modifiers.map((m) => `${m.name}${m.price > 0 ? ` (${formatMoney(m.price)})` : ""}`),
						extra: (
							<>
								<NoteButton title={`Instrucciones: ${item.productName}`} value={item.note ?? ""} />
								<ItemAttachments item={item} />
							</>
						),
					}))}
				>
					{order.items.length === 0 && <Text style={{ color: colors.textSecondaryLight }}>Cargando productos…</Text>}
					<NoteButton title="Notas del pedido" value={order.notes ?? ""} />
				</OrderItemsCard>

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
					{order.stampDiscount > 0 && (
						<AmountRow label="Premio de sellos" value={-order.stampDiscount} colors={colors} />
					)}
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
							{/* Con tarjeta el repartidor no cobra: no hay efectivo que entregar ni que deberle. */}
							{order.paymentMethod === "cash" && (
								<>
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
						</>
					)}
					<Text
						style={{
							color: colors.textSecondaryLight,
							fontSize: FontSize.sm,
						}}
					>
						{paymentNote(order)}
					</Text>
				</Card>

				</>}
				/>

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
									{order.paymentMethod === "card"
										? "Pagado con tarjeta: no cobres nada al entregar."
										: `Cobra ${formatMoney(order.total)} en efectivo al entregar.`}
								</Text>
								{pinNeeded && (
									<View>
										<InputField
											value={pin}
											onChangeText={(t) =>
												setPin(t.replace(/\D/g, "").slice(0, 4))
											}
											placeholder="PIN del cliente (4 dígitos)"
											keyboardType="number-pad"
											maxLength={4}
											{...keys.last(0)}
											flush
											error={pinMissing && pin.length < 4 ? "Escribe el PIN de 4 dígitos" : null}
										/>
									</View>
								)}
							</>
						)}
					</Card>
				)}

				{(order.status === "accepted" || order.status === "ready") && (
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

			{!wide && actionBar}
			</PageColumn>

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
		</SoftKeyboardAvoidingView>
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
	pairPrimary: { flex: 1, width: "auto" },
});
