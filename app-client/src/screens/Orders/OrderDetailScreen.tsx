import { canReorder, useReorder } from "@/hooks/useReorder";
import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import { OrderColumns } from "@coco/shared/components/order/OrderColumns";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { OrderItemsCard } from "@coco/shared/components/order/OrderItemsCard";
import { PaymentSummaryCard } from "@coco/shared/components/order/PaymentSummaryCard";
import { RouteCard } from "@coco/shared/components/order/RouteCard";
import { isTrackable } from "@/utils/tracking";
import { ActionBar } from "@coco/shared/components/ActionBar";
import { OrderTrackingMap, RouteSnapshotMap } from "@coco/shared/components/OrderTrackingMap";
import { ErrandExtras } from "@coco/shared/components/ErrandExtras";
import { useEffect, useState } from "react";
import {
	Image,
	Linking,
	ScrollView,
	Share,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { paymentNote, SERVICE_PLACE_LABELS } from "@coco/shared/constants";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";
import { NO_DRIVER_CANCEL_REASON, type Order } from "@coco/shared/core/entities";
import { useBusinessPaymentInfo } from "@coco/shared/hooks/supabase/useBusinessPaymentInfo";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ReceivedPrompt } from "@/screens/Orders/components/ReceivedPrompt";
import { CardDue } from "@/screens/Orders/components/CardDue";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { OrderStatusCard } from "@coco/shared/components/order/OrderStatusCard";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { RatingModal, ReasonModal } from "@/components/OrderModals";
import { useClientActions } from "@/hooks/clientOrders";
import { ERRAND_PAYMENT_LABELS } from "@/utils/errandUi";
import { ChoiceSheet } from "@coco/shared/components/ChoiceSheet";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { ErrandStops } from "@coco/shared/components/ErrandStops";
import { useErrandTrip } from "@coco/shared/hooks/useErrandTrip";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useCounteroffers } from "@/hooks/useCounteroffers";
import { useMarkOrderNotificationsRead } from "@coco/shared/hooks/useInbox";
import { useClientStore } from "@/hooks/useClientStore";
import { formatAppointment, formatDateTime, formatMoney, shortOrderId } from "@/utils/orderUi";
import { formatTimeIn } from "@coco/shared/utils/calendar";

export const OrderDetailScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { orderId } = useRoute<any>().params as { orderId: string };
	const order = useOrderStore((s) => s.orders.find((o) => o.id === orderId));
	useMarkOrderNotificationsRead(orderId);
	const biz = useClientStore((s) => (order?.businessId ? s.businesses[order.businessId] : undefined));
	const driver = useClientStore((s) => (order?.driverId ? s.drivers[order.driverId] : undefined));
	const { reload } = useClientActions();

	// Abierto desde un aviso, el pedido puede no estar aún en el store.
	useEffect(() => {
		if (!order) reload(orderId).catch((err) => console.error("Error cargando el pedido:", err));
	}, [order, orderId, reload]);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<PageColumn max={PAGE.split}>
			{/* Con el pedido cargado, el encabezado lo dibuja Body: ahí vive la bandera de reporte. */}
			{!order && <ScreenHeader title="Pedido" onBack={() => navigation.goBack()} />}
			{order ? (
				<Body order={order} bizName={biz?.name} bizPhone={biz?.phone} bizLogo={biz?.logoUrl} timezone={biz?.timezone} refundDays={biz?.depositRefundDays} driver={driver} />
			) : (
				<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.xl }}>Cargando pedido…</Text>
			)}
			</PageColumn>
		</View>
	);
};

interface BodyProps {
	order: Order;
	bizName?: string;
	bizPhone?: string;
	bizLogo?: string;
	timezone?: string;
	refundDays?: number;
	driver?: { name: string; phone: string };
}

const Body = ({ order, bizName, bizPhone, bizLogo, timezone, refundDays, driver }: BodyProps) => {
	const insets = useSafeAreaInsets();
	// En pantalla ancha los botones van bajo el resumen de pago.
	const wide = useIsWide();
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const { cancelService, reportService, reportDeposit, respondReschedule, rateOrder, fetchPin, releaseErrandPin, cancelErrand, cancelOrder, reportErrand, respondCounteroffer } = useClientActions();
	const isErrand = order.kind === "errand";
	const searching = isErrand && order.status === "accepted" && !order.driverId;
	const { offers } = useCounteroffers(order.id, searching);
	const isService = order.fulfillment === "service";
	// «Sí lo recibí»: envío aceptado sin repartidor, o cancelado sin que el cliente lo pidiera.
	const unsent = order.kind !== "errand" && order.fulfillment === "delivery" && order.status === "accepted" && !order.driverId;
	const cancelledOnThem =
		order.status === "cancelled" &&
		(order.cancelledBy === "business" || order.cancelledBy === "driver" || order.cancellationReason === NO_DRIVER_CANCEL_REASON);
	// Apartado de una cita o anticipo de un encargo.
	const hasDeposit = order.depositAmount > 0;
	const isPreorder = !isService && !!order.scheduledFor;
	const open = order.status === "pending" || order.status === "accepted" || order.status === "ready";
	const { info: payment } = useBusinessPaymentInfo(hasDeposit && !order.depositPaidAt && open ? order.businessId : undefined);

	const [pin, setPin] = useState<string | null>(null);
	const [rated, setRated] = useState(true);
	const [modal, setModal] = useState<"cancel" | "cancelErrand" | "cancelLocked" | "errandReport" | "report" | "rate" | null>(null);
	const { label: errandLabel } = useErrandTypes();
	const { trip, reload: reloadTrip } = useErrandTrip(order.id, order.status, isErrand);
	const [cancelReasons, setCancelReasons] = useState<{ code: string; label: string; rule: string }[]>([]);
	const [busy, setBusy] = useState(false);
	// Foto del comprobante que el cliente adjunta antes de avisar que ya depositó.
	const [proofUri, setProofUri] = useState<string | null>(null);
	// Comprobante ya enviado: ruta del bucket privado (o URL pública antigua) → URL firmada.
	const sentProofUrl = usePrivateMediaUrl(order.depositReportedAt && !order.depositPaidAt ? order.depositProofUrl : undefined);
	const pickProof = async () => {
		const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
		if (!picked.canceled) setProofUri(picked.assets[0].uri);
	};

	// El mapa del mandado sale al iniciarlo (el repartidor va a la primera parada) y dura hasta entregarlo.
	const trackErrand = isErrand && !!trip?.started_at && (order.status === "assigned" || order.status === "in_transit");
	const onTheWay = (isErrand || order.fulfillment === "delivery") && (order.status === "assigned" || order.status === "in_transit");
	// Sin PIN si el negocio no lo pide o si lo liberó (el cliente no lo recordaba).
	const showPin = onTheWay && order.pinRequired && !order.pinReleasedAt;
	const pinReleased = onTheWay && order.pinRequired && !!order.pinReleasedAt;
	useEffect(() => {
		if (showPin) fetchPin(order.id).then(setPin).catch((err) => console.error("Error cargando el PIN:", err));
	}, [showPin, order.id]);

	// order_reviews tiene una fila por pedido calificado; si no se puede leer se deja intentar.
	useEffect(() => {
		if (order.status !== "delivered" || (isErrand && !order.driverId)) return;
		supabase
			.from("order_reviews")
			.select("order_id")
			.eq("order_id", order.id)
			.maybeSingle()
			.then(({ data, error }) => setRated(!error && !!data));
	}, [order.status, order.id, supabase]);

	const run = async (fn: () => Promise<void>, errorTitle: string) => {
		setBusy(true);
		try {
			await fn();
			setModal(null);
		} catch (err: any) {
			showDialog({ title: errorTitle, message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};

	// «Cancelar cita» abre directo la hoja de motivo; el aviso del apartado va dentro de la hoja.
	const cancelWarning =
		hasDeposit && order.depositPaidAt
			? `Si cancelas con menos de ${refundDays ?? 1} día(s) de anticipación, pierdes tu apartado (salvo en la primera hora después de apartar, si faltan más de 2 horas). Con más anticipación el negocio te lo devuelve.`
			: "¿Seguro que quieres cancelar tu cita?";

	const confirmCancelErrand = () =>
		showDialog({
			title: "Cancelar mandado",
			message: "¿Seguro que quieres cancelar tu mandado?",
			type: "options",
			intent: "warning",
			confirmText: "Sí, cancelar",
			cancelText: "No",
			onConfirm: () => setModal("cancelErrand"),
		});

	const confirmReleasePin = () =>
		showDialog({
			title: "Liberar código",
			message: "El repartidor podrá entregar sin pedir el código. Libéralo solo si ya recibiste todo o quien recibe no puede dártelo.",
			type: "options",
			intent: "warning",
			confirmText: "Liberar",
			cancelText: "Cancelar",
			onConfirm: () => run(() => releaseErrandPin(order.id), "No se pudo liberar"),
		});

	const doCancel = (reason: string) =>
		run(async () => {
			const refund = await cancelService(order.id, reason || undefined);
			showDialog({
				title: "Cita cancelada",
				message:
					refund === "pending"
						? "El negocio te devolverá tu apartado por transferencia. Si no te llega, podrás reportarlo desde aquí."
						: refund === "forfeited"
							? "Cancelaste con poca anticipación, así que el negocio conserva tu apartado."
							: "Tu cita se canceló.",
				intent: "info",
			});
		}, "No se pudo cancelar");

	const hasProposal = isService && open && !!order.proposedFor && !!order.proposalExpiresAt && order.proposalExpiresAt.getTime() > Date.now();

	const acceptProposal = () =>
		run(async () => {
			await respondReschedule(order.id, true);
			showDialog({ title: "Nuevo horario aceptado", message: "Tu cita cambió de horario.", intent: "success" });
		}, "No se pudo aceptar el horario");

	const confirmRejectProposal = () =>
		showDialog({
			title: "Rechazar nuevo horario",
			message:
				hasDeposit && (order.depositPaidAt || order.depositReportedAt)
					? "Se cancelará tu cita y el negocio te devolverá tu apartado completo por transferencia."
					: "Se cancelará tu cita.",
			type: "options",
			intent: "warning",
			confirmText: "Sí, cancelar cita",
			cancelText: "No",
			onConfirm: () =>
				run(async () => {
					await respondReschedule(order.id, false);
					showDialog({ title: "Cita cancelada", message: "Cancelamos tu cita por el cambio de horario.", intent: "info" });
				}, "No se pudo rechazar el horario"),
		});

	const canCancelErrand =
		isErrand && (order.status === "accepted" || order.status === "assigned" || order.status === "in_transit") && !trip?.cancel_requested_at;
	// Candado: libre hasta que el repartidor inicia (o recibe tu dinero).
	const locked = order.status === "in_transit" || (order.status === "assigned" && (!!trip?.started_at || !!order.advanceCollectedAt));
	const canReportErrand =
		isErrand && order.status === "delivered" && !!order.driverId && !!trip && !trip.reported &&
		Date.now() - (order.deliveredAt ?? order.createdAt).getTime() < 48 * 3600_000;

	// Pedido a negocio: libre mientras no lo aceptan; después solo con motivo.
	const canCancelOrder =
		!isErrand && !isService && !order.cancelRequestedAt &&
		["pending", "accepted", "ready", "assigned", "in_transit"].includes(order.status);
	const businessReasons = [
		...(order.fulfillment === "delivery" ? [{ id: "overdue", label: "No llegó en el tiempo máximo" }] : []),
		{ id: "mutual", label: "De común acuerdo con el negocio" },
		{ id: "other", label: "Otro motivo (lo revisa soporte)" },
	];

	const afterCancel = (result: "cancelled" | "requested" | "review") => {
		if (result === "requested") {
			showDialog({ title: "Solicitud enviada", message: isErrand ? "El repartidor debe confirmar la cancelación." : "El negocio debe confirmar la cancelación.", intent: "info" });
		} else if (result === "review") {
			showDialog({ title: "Lo revisaremos", message: `Tu solicitud llegó a soporte. Mientras tanto el ${isErrand ? "mandado" : "pedido"} sigue activo.`, intent: "info" });
		}
	};

	const openLockedCancel = async () => {
		const { data, error } = await supabase.from("errand_cancel_reasons").select("code, label, rule").eq("active", true).order("position");
		if (error) return showDialog({ title: "No se pudo cargar", message: error.message, intent: "error" });
		setCancelReasons(data);
		setModal("cancelLocked");
	};

	const doLockedCancel = (code: string, note: string) =>
		run(async () => {
			const result = await cancelErrand(order.id, note, code);
			await reloadTrip();
			afterCancel(result);
		}, "No se pudo cancelar");

	const answerOffer = (offerId: string, accept: boolean) =>
		run(() => respondCounteroffer(offerId, order.id, accept), "No se pudo responder");

	const canCancelService = isService && open && !!order.scheduledFor && order.scheduledFor.getTime() > Date.now();
	// Reportar: el negocio no devolvió el apartado a tiempo, o dice que sí y no te llegó.
	const canReport =
		((order.depositRefund === "pending" && !!order.depositRefundDueAt && order.depositRefundDueAt.getTime() < Date.now()) ||
			order.depositRefund === "refunded");

	const call = (phone?: string) => phone && Linking.openURL(`tel:${phone}`);
	const whatsapp = (phone?: string) => phone && Linking.openURL(`https://wa.me/52${phone.replace(/\D/g, "").slice(-10)}`);

	const canRate = order.status === "delivered" && !rated && (!isErrand || !!order.driverId);
	// Pedido a domicilio: recorrido con negocio, entrega, mapa y contacto del negocio y del repartidor.
	const showRoute = !isErrand && order.fulfillment === "delivery";
	const { reorder, busy: reordering } = useReorder();
	const again = canReorder(order);
	// El siguiente paso va en la barra fija, junto a «⋯», no suelto en el contenido.
	const trackable = isTrackable(order);
	const depositDue = hasDeposit && !order.depositPaidAt && !order.depositReportedAt && open;
	const hasFooter = canCancelOrder || canCancelErrand || canRate || canCancelService || again || trackable || depositDue;
	// Reportar va en la bandera del encabezado (como en negocio y repartidor), no en la barra de abajo.
	const reportModal = canReportErrand ? "errandReport" : canReport ? "report" : null;

	const actionBar = hasFooter && (
		<ActionBar
			embedded={wide}
			amount={wide ? undefined : { label: order.totalIsEstimate ? "Total estimado" : "Total", value: formatMoney(order.total) }}
			deadline={order.status === "pending" ? order.expiresAt : undefined}
			primary={
				trackable
					? { title: "Seguir mi pedido", onPress: () => navigation.navigate("Tracking", { orderId: order.id }) }
					: depositDue
						? {
								title: "Ya deposité",
								disabled: !proofUri,
								loading: busy,
								onPress: () =>
									run(async () => {
										await reportDeposit(order.id, proofUri!);
										setProofUri(null);
									}, "No se pudo avisar"),
							}
						: canRate
					? { title: isErrand ? "Calificar a mi repartidor" : "Calificar mi pedido", onPress: () => setModal("rate") }
					: again
						? { title: "Volver a pedir", loading: reordering, onPress: () => void reorder(order) }
						: undefined
			}
			actions={[
				canRate && again && { label: "Volver a pedir", disabled: reordering, onPress: () => void reorder(order) },
				canCancelErrand && { label: "Cancelar mandado", negative: true, onPress: locked ? openLockedCancel : confirmCancelErrand },
				canCancelOrder && { label: "Cancelar pedido", negative: true, onPress: () => setModal(order.status === "pending" ? "cancelErrand" : "cancelLocked") },
				canCancelService && { label: "Cancelar cita", negative: true, onPress: () => setModal("cancel") },
			]}
		/>
	);

	return (
		<View style={styles.flex}>
		<ScreenHeader
			title={`Pedido #${shortOrderId(order.id)}`}
			onBack={() => navigation.goBack()}
			rightActions={
				reportModal ? (
					<TouchableOpacity
						style={[styles.headerButton, { backgroundColor: colors.inputBg }]}
						disabled={busy}
						onPress={() => setModal(reportModal)}
						accessibilityRole="button"
						accessibilityLabel="Reportar un problema"
						hitSlop={8}
					>
						<Ionicons name="flag-outline" size={20} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				) : undefined
			}
		/>
		<ScrollView
			style={styles.flex}
			contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg, paddingBottom: hasFooter ? Spacing.lg : insets.bottom + Spacing.lg }}
		>
			{isErrand && <Text style={[styles.biz, { color: colors.textPrimaryLight }]}>{errandLabel(order.errandType)}</Text>}
			<OrderStatusCard
				badge={<OrderStatusBadge order={order} />}
				meta={<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{formatDateTime(order.createdAt)}</Text>}
			>
			{order.status === "pending" && order.expiresAt && (
				<Note icon="time-outline" color={colors.warning}>
					{isService
						? `El negocio confirma tu cita antes de ${formatDateTime(order.expiresAt)}.`
						: isPreorder
							? `El negocio confirma tu encargo antes de ${formatDateTime(order.expiresAt)}.`
							: `Esperando que el negocio confirme tu pedido. Si no responde antes de las ${formatTimeIn(order.expiresAt)}, se cancela solo.`}
				</Note>
			)}
			{order.status === "cancelled" && (
				<Note icon="close-circle-outline" color={colors.error}>
					{order.cancelledBy === "system" && !order.cancellationReason ? "El negocio no respondió a tiempo." : order.cancellationReason ?? "Pedido cancelado."}
					{order.cancelledBy === "business" ? " (Cancelado por el negocio)" : order.cancelledBy === "client" ? " (Cancelado por ti)" : ""}
				</Note>
			)}
			</OrderStatusCard>

			{order.paymentMethod === "card" && !order.cardPaidAt && order.status === (isErrand ? "assigned" : "pending") && (
				<CardDue order={order} />
			)}
			{(unsent || cancelledOnThem) && <ReceivedPrompt orderId={order.id} isService={isService} waiting={unsent} />}

			{reportModal && (
				<Note icon="flag-outline" color={colors.textSecondaryLight}>
					{canReportErrand ? "¿No te llegó? Toca la bandera de arriba." : "¿Problema con tu apartado? Toca la bandera de arriba."}
				</Note>
			)}

			{isErrand && <ErrandExtras orderId={order.id} status={order.status} />}

			{isErrand && (
				<Section title="Tu mandado">
					<Text style={{ color: colors.textPrimaryLight }}>{order.errandDescription}</Text>
					{order.subtotal > 0 && order.errandPayment && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Dinero del mandado {formatMoney(order.subtotal)} · {ERRAND_PAYMENT_LABELS[order.errandPayment].title}
						</Text>
					)}
				</Section>
			)}

			{isErrand && trip && trip.stops.length > 0 && (
				<Section title="Recorrido">
					<ErrandStops trip={trip} viewer="client" />
					{order.status === "assigned" && !trip.started_at && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							El repartidor aún no inicia: puedes cancelar libremente.
						</Text>
					)}
					{!!trip.deadline && (order.status === "assigned" || order.status === "in_transit") && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Tiempo máximo: {formatDateTime(new Date(trip.deadline))}
						</Text>
					)}
					{!!trip.cancel_requested_at && order.status !== "cancelled" && (
						<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>Esperando que el repartidor confirme la cancelación.</Text>
					)}
					{trip.reported && <Text style={{ color: colors.warning, fontSize: FontSize.sm }}>Reporte enviado a soporte.</Text>}
				</Section>
			)}

			{/* Mandado: desde que el repartidor lo inicia, con todas sus paradas. */}
			{isErrand && !!order.driverId && trackErrand && <OrderTrackingMap driverId={order.driverId} stops={trip?.stops} orderId={order.id} />}
			{isErrand && order.status === "delivered" && !!order.routeSnapshot && <RouteSnapshotMap snapshot={order.routeSnapshot} />}

			{searching && (
				<Section title="Contraofertas">
					{offers.length === 0 ? (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Buscando repartidor. Si alguno propone otra tarifa, aparecerá aquí.
						</Text>
					) : (
						offers.map((o) => (
							<View key={o.id} style={styles.offer}>
								<Text style={{ flex: 1, color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
									Un repartidor pide {formatMoney(o.amount)}
								</Text>
								<TouchableOpacity disabled={busy} onPress={() => answerOffer(o.id, false)} style={[styles.action, { backgroundColor: colors.inputBg }]}>
									<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>Rechazar</Text>
								</TouchableOpacity>
								<TouchableOpacity disabled={busy} onPress={() => answerOffer(o.id, true)} style={[styles.action, { backgroundColor: colors.clientBg }]}>
									<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold }}>Aceptar</Text>
								</TouchableOpacity>
							</View>
						))
					)}
				</Section>
			)}

			{isService && order.scheduledFor && (
				<Section title="Tu cita">
					<Text style={{ color: colors.textPrimaryLight }}>{formatAppointment(order.scheduledFor, timezone)}</Text>
					{order.servicePlace && (
						<Text style={{ color: colors.textSecondaryLight }}>{SERVICE_PLACE_LABELS[order.servicePlace]}</Text>
					)}
					{!!order.durationMinutes && <Text style={{ color: colors.textSecondaryLight }}>Duración estimada: {order.durationMinutes} min</Text>}
				</Section>
			)}

			{isPreorder && order.scheduledFor && (
				<Section title="Tu encargo">
					<Text style={{ color: colors.textPrimaryLight }}>Para el {formatAppointment(order.scheduledFor, timezone)}</Text>
				</Section>
			)}

			{hasProposal && order.proposedFor && order.proposalExpiresAt && (
				<Section title="El negocio propone otro horario">
					<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{formatAppointment(order.proposedFor, timezone)}</Text>
					{!!order.proposalNote && <Text style={{ color: colors.textSecondaryLight }}>{order.proposalNote}</Text>}
					<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
						Respóndelo antes de {formatDateTime(order.proposalExpiresAt)}; si no, la cita se cancela
						{hasDeposit && (order.depositPaidAt || order.depositReportedAt) ? " y el negocio te devuelve tu apartado." : "."}
					</Text>
					<View style={styles.buttonRow}>
						<PrimaryButton title="Rechazar" onPress={confirmRejectProposal} disabled={busy} style={{ flex: 1, backgroundColor: colors.error }} />
						<PrimaryButton title="Aceptar" onPress={acceptProposal} loading={busy} style={styles.flex} />
					</View>
				</Section>
			)}

			<OrderColumns
				footer={wide ? actionBar : undefined}
				left={<>
			{!isErrand && (
				<BusinessIdentityCard
					logoUrl={bizLogo}
					name={bizName ?? "Negocio"}
					subtitle="Negocio"
					contact={{ onCall: () => call(bizPhone), onWhatsapp: () => whatsapp(bizPhone), disabled: !bizPhone }}
				>
					{!!order.cancelRequestedAt && order.status !== "cancelled" && order.status !== "delivered" && (
						<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>Esperando que el negocio confirme la cancelación.</Text>
					)}
					{!isService && open && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Para cambiar tu pedido, comunícate con el negocio.</Text>
					)}
				</BusinessIdentityCard>
			)}
			{/* Con repartidor asignado, y hasta el historial. */}
			{!!driver && (
				<BusinessIdentityCard
					icon="person"
					name={driver.name}
					subtitle="Tu repartidor"
					contact={{ onCall: () => call(driver.phone), onWhatsapp: () => whatsapp(driver.phone), disabled: !driver.phone }}
				/>
			)}
			{!isErrand && (showRoute ? (
				<RouteCard
					steps={[
						{ key: "business", label: "Recoger en", name: bizName ?? "Negocio", done: order.status === "in_transit" || order.status === "delivered" },
						{
							key: "delivery",
							label: "Entregar en",
							address: order.deliveryAddress,
							done: order.status === "delivered",
						},
					]}
				>
					{order.status === "delivered" && !!order.routeSnapshot && <RouteSnapshotMap snapshot={order.routeSnapshot} />}
				</RouteCard>
			) : order.fulfillment !== "service" || order.servicePlace === "at_client" ? (
				<Section title={order.fulfillment === "pickup" ? "Recoges en" : order.fulfillment === "service" ? "Dirección de la cita" : "Entrega en"}>
					<Text style={{ color: colors.textPrimaryLight }}>{order.deliveryAddress}</Text>
				</Section>
			) : (
				<Section title="Dirección del negocio">
					<Text style={{ color: colors.textPrimaryLight }}>{order.deliveryAddress}</Text>
				</Section>
			))}

			{showPin && (
				<Section title="Código de entrega">
					<Text style={[styles.pin, { color: colors.clientBg }]}>{pin ?? "····"}</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{isErrand
							? "Es la clave de la entrega: quien reciba se la da al repartidor. Si recibe otra persona, compártesela por WhatsApp. Si nadie puede dársela, libéralo desde aquí. No lo hagas antes."
							: "Si el repartidor te lo pide al entregar, dáselo. No lo compartas antes."}
					</Text>
					{isErrand && !!pin && (
						<View style={{ flexDirection: "row", gap: Spacing.sm }}>
							<View style={{ flex: 1 }}>
								<SecondaryButton title="Liberar código" onPress={confirmReleasePin} />
							</View>
							<View style={{ flex: 1 }}>
								<SecondaryButton
									title="Compartir"
									onPress={() =>
										void Share.share({ message: `El código de entrega de tu mandado Coco es ${pin}. Dáselo al repartidor cuando llegue.` })
									}
								/>
							</View>
						</View>
					)}
				</Section>
			)}

			{pinReleased && (
				<Section title="Código de entrega">
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{isErrand ? "El código está liberado: el repartidor ya puede entregar sin pedirlo." : "El negocio liberó el código: el repartidor ya puede entregarte el pedido sin pedírtelo."}
					</Text>
				</Section>
			)}

			{hasDeposit && (
				<Section title={isService ? "Apartado" : "Anticipo"}>
					<Text style={{ color: colors.textPrimaryLight }}>
						{formatMoney(order.depositAmount)} ·{" "}
						{order.depositPaidAt
							? "recibido por el negocio"
							: order.depositReportedAt
								? "avisaste que ya depositaste: el negocio lo confirmará"
								: open
									? "pendiente de pago"
									: "no pagado"}
					</Text>
					{!order.depositPaidAt && !order.depositReportedAt && open && order.depositDueAt && (
						<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
							Transfiere antes de {formatDateTime(order.depositDueAt)} o {isService ? "el horario se libera" : "el encargo se cancela"}. El negocio confirma al recibirlo.
						</Text>
					)}
					{!order.depositPaidAt && open && payment && (payment.clabe || payment.bankName) && (
						<View style={[styles.bank, { backgroundColor: colors.inputBg }]}>
							{!!payment.bankName && <Text style={{ color: colors.textPrimaryLight }}>Banco: {payment.bankName}</Text>}
							{!!payment.accountHolder && <Text style={{ color: colors.textPrimaryLight }}>Titular: {payment.accountHolder}</Text>}
							{!!payment.clabe && (
								<Text selectable style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
									CLABE: {payment.clabe}
								</Text>
							)}
							{!!payment.notes && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{payment.notes}</Text>}
						</View>
					)}
					{!!sentProofUrl && (
						<Image source={{ uri: sentProofUrl }} style={styles.proof} resizeMode="cover" />
					)}
					{!order.depositPaidAt && !order.depositReportedAt && open && (
						<View style={styles.proofBox}>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Cuando transfieras, adjunta la foto o captura de tu comprobante y avisa al negocio.
							</Text>
							{proofUri && <Image source={{ uri: proofUri }} style={styles.proof} resizeMode="cover" />}
							<TouchableOpacity
								style={[styles.proofPick, { borderColor: colors.borderLight }]}
								activeOpacity={0.7}
								disabled={busy}
								onPress={pickProof}
							>
								<Ionicons name="image-outline" size={18} color={colors.textPrimaryLight} />
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
									{proofUri ? "Cambiar comprobante" : "Adjuntar comprobante"}
								</Text>
							</TouchableOpacity>
						</View>
					)}
					{order.depositRefund === "pending" && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>El negocio debe devolverte tu dinero por transferencia.</Text>
					)}
					{order.depositRefund === "refunded" && (
						<Text style={{ color: colors.success, fontSize: FontSize.sm }}>El negocio ya te devolvió tu dinero.</Text>
					)}
					{order.depositRefund === "forfeited" && (
						<Text style={{ color: colors.error, fontSize: FontSize.sm }}>El apartado se conservó por cancelación tardía o inasistencia.</Text>
					)}
				</Section>
			)}

				</>}
				right={<>
				{isErrand && (
				<Section title="Pago">
					<View style={styles.sumRow}>
						<Text style={{ color: colors.textSecondaryLight }}>Tarifa del repartidor</Text>
						<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(order.deliveryCost)}</Text>
					</View>
					{order.subtotal > 0 && (
						<View style={styles.sumRow}>
							<Text style={{ color: colors.textSecondaryLight }}>Dinero del mandado</Text>
							<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(order.subtotal)}</Text>
						</View>
					)}
					<View style={styles.sumRow}>
						<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{order.paymentMethod === "card" ? "Total" : "Total en efectivo"}</Text>
						<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(order.total)}</Text>
					</View>
					{order.paymentMethod === "card" && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							{order.cardPaidAt
								? `Pagaste ${formatMoney(order.cardAmount ?? 0)} con tarjeta. En efectivo: ${formatMoney(Math.max(0, order.total - (order.cardAmount ?? 0)))}.`
								: "La tarifa se paga con tarjeta; el resto, en efectivo."}
						</Text>
					)}
				</Section>
				)}
			{!isErrand && (
				<>
					<OrderItemsCard
						title="Artículos"
						items={order.items.map((i) => ({
							id: i.id,
							quantity: i.quantity,
							name: i.productName,
							measured: i.measured,
							price: formatMoney(i.subtotal),
							modifiers: i.modifiers.map((m) => m.name),
							note: i.note,
						}))}
					/>
					<PaymentSummaryCard
						rows={[
							{ label: "Subtotal", value: formatMoney(order.subtotal) },
							order.fulfillment === "delivery" && { label: "Envío", value: order.freeShipping ? "Gratis" : formatMoney(order.deliveryCost) },
							order.stampDiscount > 0 && { label: "Premio de sellos", value: `-${formatMoney(order.stampDiscount)}`, tone: "success" },
							isPreorder && !!order.depositPaidAt && { label: "Anticipo pagado", value: `-${formatMoney(order.depositAmount)}`, tone: "success" },
						]}
						highlight={{
							label: `Total${order.totalIsEstimate && order.status !== "delivered" ? " aproximado" : ""}`,
							value: formatMoney(order.total),
							caption: paymentNote(order),
							tone: order.paymentMethod === "cash" ? "warning" : "success",
						}}
					>
						{!!order.notes && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Notas: {order.notes}</Text>}
					</PaymentSummaryCard>
				</>
			)}

				</>}
			/>
		</ScrollView>
		{!wide && actionBar}
			<ReasonModal
				visible={modal === "cancel"}
				title="Motivo de la cancelación"
				label="Cuéntale al negocio por qué (opcional)"
				message={cancelWarning}
				confirmLabel="Cancelar cita"
				loading={busy}
				onClose={() => setModal(null)}
				onConfirm={doCancel}
			/>
			<ReasonModal
				visible={modal === "cancelErrand"}
				title="Motivo de la cancelación"
				label="Cuéntanos por qué cancelas"
				confirmLabel={isErrand ? "Cancelar mandado" : "Cancelar pedido"}
				minLength={3}
				loading={busy}
				onClose={() => setModal(null)}
				onConfirm={(text) => run(async () => void (await (isErrand ? cancelErrand(order.id, text) : cancelOrder(order.id, text).then(afterCancel))), "No se pudo cancelar")}
			/>
			<ChoiceSheet
				visible={modal === "cancelLocked"}
				title={isErrand ? "El repartidor ya comenzó" : "El negocio ya aceptó"}
				choices={isErrand ? cancelReasons.map((r) => ({ id: r.code, label: r.label })) : businessReasons}
				notePlaceholder="Cuéntanos qué pasó"
				noteRequiredFor="other"
				confirmLabel="Enviar"
				destructive
				onCancel={() => setModal(null)}
				onConfirm={isErrand ? doLockedCancel : (code, note) => run(async () => afterCancel(await cancelOrder(order.id, note, code)), "No se pudo cancelar")}
			/>
			<ReasonModal
				visible={modal === "errandReport"}
				title="No recibí mi mandado"
				label="Cuéntanos qué pasó (mínimo 10 caracteres)"
				confirmLabel="Enviar reporte"
				minLength={10}
				loading={busy}
				onClose={() => setModal(null)}
				onConfirm={(text) =>
					run(async () => {
						await reportErrand(order.id, text);
						await reloadTrip();
						showDialog({ title: "Reporte enviado", message: "Lo revisaremos y te avisaremos.", intent: "success" });
					}, "No se pudo enviar el reporte")
				}
			/>
			<ReasonModal
				visible={modal === "report"}
				title="Reportar problema"
				label="Cuéntanos qué pasó (mínimo 10 caracteres)"
				confirmLabel="Enviar reporte"
				minLength={10}
				loading={busy}
				onClose={() => setModal(null)}
				onConfirm={(text) =>
					run(async () => {
						await reportService(order.id, text);
						showDialog({ title: "Reporte enviado", message: "Lo revisaremos y te avisaremos el resultado.", intent: "success" });
					}, "No se pudo enviar el reporte")
				}
			/>
			<RatingModal
				visible={modal === "rate"}
				withDriver={!!order.driverId}
				withBusiness={!isErrand}
				loading={busy}
				onClose={() => setModal(null)}
				onSubmit={(b, d, title, comment) =>
					run(async () => {
						await rateOrder(order.id, d, isErrand ? 0 : b, title, comment); // en un mandado la base ignora la calificación del negocio
						setRated(true);
						showDialog({ title: "¡Gracias!", message: "Tu calificación nos ayuda a mejorar.", intent: "success" });
					}, "No se pudo calificar")
				}
			/>
		</View>
	);
};


const Section = ({ title, children }: { title: string; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.section, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textTransform: "uppercase" }}>{title}</Text>
			{children}
		</View>
	);
};

const Note = ({ icon, color, children }: { icon: keyof typeof Ionicons.glyphMap; color: string; children: React.ReactNode }) => (
	<View style={styles.note}>
		<Ionicons name={icon} size={20} color={color} />
		<Text style={{ flex: 1, color, fontSize: FontSize.sm }}>{children}</Text>
	</View>
);

const styles = StyleSheet.create({
	buttonRow: { flexDirection: "row", justifyContent: "center", gap: Spacing.sm },
	headerButton: { width: 40, height: 40, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	flex: { flex: 1 },
	container: { flex: 1 },
	proofBox: { gap: Spacing.sm, marginTop: Spacing.xs },
	proof: { width: "100%", height: 180, borderRadius: BorderRadius.md },
	proofPick: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, paddingVertical: Spacing.sm + 2, borderRadius: BorderRadius.md, borderWidth: 1 },
	biz: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	section: { padding: Spacing.md, gap: Spacing.xs, borderWidth: 1, borderRadius: BorderRadius.lg },
	note: { flexDirection: "row", gap: Spacing.sm, alignItems: "flex-start" },
	pin: { fontSize: 36, fontWeight: FontWeight.bold, letterSpacing: 8 },
	bank: { padding: Spacing.sm, borderRadius: BorderRadius.md, gap: 2 },
	offer: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	sumRow: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
	sep: { height: StyleSheet.hairlineWidth },
	total: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	action: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
});
