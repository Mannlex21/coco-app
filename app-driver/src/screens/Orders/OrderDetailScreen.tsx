import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import { OrderColumns } from "@coco/shared/components/order/OrderColumns";
import { OrderItemsCard } from "@coco/shared/components/order/OrderItemsCard";
import { PaymentSummaryCard } from "@coco/shared/components/order/PaymentSummaryCard";
import { RouteCard } from "@coco/shared/components/order/RouteCard";
import { OrderTrackingMap, RouteSnapshotMap } from "@coco/shared/components/OrderTrackingMap";
import { cashReturnPending, orderRouteStops, showsLiveRoute } from "@coco/shared/utils/orderRoute";
import { locationProblem } from "@/services/locationTask";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { InputField } from "@coco/shared/components/InputField";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { ActionBar } from "@coco/shared/components/ActionBar";
import type { ProblemKind } from "@/hooks/useDriverActions";
import { ErrandExtras } from "@coco/shared/components/ErrandExtras";
import { formatScheduled } from "@coco/shared/utils/scheduleSlots";
import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	Linking,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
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
import { OfferInfo } from "@/components/OfferInfo";
import { ChoiceSheet } from "@coco/shared/components/ChoiceSheet";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { cashProblemChoices } from "@coco/shared/utils/cashReport";
import { CounterOfferSheet } from "@/components/CounterOfferSheet";
import { ErrandStops } from "@coco/shared/components/ErrandStops";
import { useErrandTrip } from "@coco/shared/hooks/useErrandTrip";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useMyLocation } from "@/hooks/useMyLocation";
import { MapPickerSheet } from "@coco/shared/components/MapPickerSheet";
import { LinkRow } from "@coco/shared/components/LinkRow";
import { ContactButtons } from "@coco/shared/components/ContactButtons";
import {
	haversineKm,
	isValidGeo,
	whatsappUrl,
	type MapTarget,
} from "@/utils/geo";
import { changeFor, parseAmount } from "@/utils/money";
import {
	amountToCollect,
	ERRAND_PAYMENT_LABEL,
	driverShare,
	cashToBusiness,
	businessOwesDriver,
	formatMoney,
	formatTimeAgo,
	isErrand,
	owesCash,
	shortOrderId,
} from "@/utils/orderUi";

const CANCELLED_BY_LABEL = {
	client: "el cliente",
	business: "el negocio",
	driver: "el repartidor",
	system: "el sistema",
} as const;

const PIN_PROBLEMS = [
	{ id: "none", label: "Quien recibe no tiene el PIN" },
	{ id: "unreachable", label: "No puedo contactar al cliente" },
	{ id: "other", label: "Otro motivo" },
];
const RELEASE_REASONS = [
	{ id: "emergency", label: "Tuve una emergencia" },
	{ id: "vehicle", label: "Problema con mi vehículo" },
	{ id: "too_far", label: "Queda muy lejos" },
	{ id: "other", label: "Otro motivo" },
];
const RELEASE_LABELS = Object.fromEntries(
	RELEASE_REASONS.map((r) => [r.id, r.label]),
);

const PROBLEM_KINDS = [
	{ id: "client_unreachable", label: "El cliente no contesta" },
	{ id: "wrong_address", label: "La dirección no existe o es incorrecta" },
	{ id: "business_delay", label: "El pedido no está listo en el negocio" },
	{ id: "other", label: "Otro problema" },
] as const;

const ERRAND_PROBLEM_KINDS = [
	{ id: "client_unreachable", label: "El cliente no contesta" },
	{ id: "wrong_address", label: "La dirección no existe o es incorrecta" },
	{ id: "place_closed", label: "El lugar está cerrado" },
	{ id: "not_available", label: "No hay lo que pidió el cliente" },
	{ id: "not_enough_money", label: "No alcanza el dinero del mandado" },
	{ id: "other", label: "Otro problema" },
] as const;

export const OrderDetailScreen = ({ route, navigation }: any) => {
	const { orderId } = route.params as { orderId: string };
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const mapOn = usePlatformSettings("map_")?.map_enabled === 1;
	const keys = useFormKeys();
	const isTablet = useIsTablet();
	const order = useDriverStore((state) =>
		state.orders.find((o) => o.id === orderId),
	);
	const {
		acceptOffer,
		startDelivery,
		confirmDelivery,
		releaseOrder,
		reportProblem,
		reportPinProblem,
		counterOffer,
		withdrawCounterOffer,
		collectAdvance,
		startErrand,
		completeStop,
		respondCancel,
		handCash,
		reportCashProblem,
	} = useDriverActions();
	const supabase = useSupabaseContext();
	const { location: here, locate } = useMyLocation();
	// La distancia se calcula al entrar: un solo intento de ubicación (pide el permiso si hace falta).
	const [locState, setLocState] = useState<"loading" | "ok" | "failed">("loading");
	useEffect(() => {
		let alive = true;
		locate().then((found) => alive && setLocState(found ? "ok" : "failed"));
		return () => {
			alive = false;
		};
	}, [locate]);
	const [busy, setBusy] = useState(false);
	const [footerHeight, setFooterHeight] = useState(0);
	const [releasing, setReleasing] = useState(false);
	const [reporting, setReporting] = useState(false);
	const [reportingPin, setReportingPin] = useState(false);
	const [reportingCash, setReportingCash] = useState(false);
	const [paid, setPaid] = useState("");
	const [pin, setPin] = useState("");
	const notice = useNotice();
	const [pinMissing, setPinMissing] = useState(false);
	const [countering, setCountering] = useState(false);
	const [routeTo, setRouteTo] = useState<MapTarget | null>(null);
	const { label: errandLabel } = useErrandTypes();
	const { trip, reload: reloadTrip } = useErrandTrip(orderId, order?.status ?? "", order?.kind === "errand");

	// El PIN se pide si el pedido lo exige y el negocio no lo liberó (el cliente no lo recordaba).
	const pinNeeded = !!order && order.pinRequired && !order.pinReleasedAt;
	const pinReleased = !!order && order.pinRequired && !!order.pinReleasedAt;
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
	const chat = (phone: string) => Linking.openURL(whatsappUrl(phone));
	const businessTarget: MapTarget = {
		location: order.businessLocation,
		text: `${order.businessName} ${order.businessAddress}`,
	};
	const clientTarget: MapTarget = {
		location: order.deliveryLocation,
		text: order.deliveryAddress,
	};
	const fromBusiness =
		here && isValidGeo(order.businessLocation)
			? haversineKm(here, order.businessLocation)
			: null;
	const fromClient =
		here && isValidGeo(order.deliveryLocation)
			? haversineKm(here, order.deliveryLocation)
			: null;
	const errand = isErrand(order);
	const cashDue = owesCash(order);
	const inFlight = order.status === "assigned" || order.status === "in_transit";
	const canReportCash = !!cashDue && !order.cashReportOpenAt;
	const hasFooter =
		offer ||
		order.status === "assigned" ||
		order.status === "in_transit" ||
		(cashDue && !order.cashHandedAt && !order.cashReportOpenAt);
	// Una oferta sin nada que mostrar en la tarjeta de montos no la dibuja (quedaría vacía).
	const showMoneyCard =
		!offer ||
		order.deliveryDistanceKm !== undefined ||
		!!order.minVehicle ||
		!!order.allowedVehicles ||
		(errand ? order.subtotal > 0 : order.freeShipping);
	const toCollect = amountToCollect(order);
	const needsAdvance =
		errand && order.errandPayment === "driver_picks_up" && order.subtotal > 0;
	const advanceDone = !!order.advanceCollectedAt;
	const change = changeFor(toCollect, parseAmount(paid));
	const open = (url: string) =>
		Linking.openURL(url).catch(() =>
			showDialog({
				title: "No se pudo abrir el mapa",
				message: "Verifica que tengas una app de mapas.",
				intent: "error",
			}),
		);

	// Botón principal del mandado: iniciar y luego completar cada parada (la última es «Confirmar entrega»).
	const stop = trip?.stops.find((s) => !s.done);
	const errandStep = !trip?.started_at
		? {
				title: "Iniciar mandado",
				message: "El cliente verá que ya comenzaste. Desde ahora solo podrá cancelar con un motivo válido.",
				disabled: !trip,
				action: () => startErrand(order.id),
			}
		: {
				title: `Completé la parada ${stop?.position ?? ""}`,
				message: stop?.address ? `¿Ya terminaste en: ${stop.address}?` : "¿Ya terminaste esta parada?",
				// Si el dinero se recoge con el cliente, hace falta antes de salir al último punto.
				disabled: !stop || (needsAdvance && !advanceDone && trip.stops.filter((s) => !s.done).length === 2),
				action: () => completeStop(order.id, stop!.position),
			};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={`Pedido #${shortOrderId(order.id)}`}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
				rightActions={
					inFlight || canReportCash ? (
						<TouchableOpacity
							style={[
								styles.headerButton,
								{ backgroundColor: colors.inputBg },
								isTablet && styles.headerButtonWide,
							]}
							disabled={busy}
							onPress={() => (inFlight ? setReporting(true) : setReportingCash(true))}
							accessibilityRole="button"
							accessibilityLabel="Reportar un problema"
							hitSlop={8}
						>
							<Ionicons
								name="flag-outline"
								size={20}
								color={colors.textPrimaryLight}
							/>
							{isTablet && (
								<Text
									style={{
										color: colors.textPrimaryLight,
										fontWeight: FontWeight.semibold,
									}}
								>
									Reportar un problema
								</Text>
							)}
						</TouchableOpacity>
					) : undefined
				}
			/>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: hasFooter
						? footerHeight + Spacing.md
						: insets.bottom + Spacing.xl },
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

				{!!order.scheduledFor && (
					<Card colors={colors}>
						<Text style={[styles.strong, { color: colors.warning }]}>
							Encargo: entregar el {formatScheduled(order.scheduledFor)}
						</Text>
					</Card>
				)}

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

				{mine && !!trip?.cancel_requested_at && (order.status === "assigned" || order.status === "in_transit") && (
					<Card colors={colors}>
						<Text style={[styles.strong, { color: colors.warning }]}>El cliente pide cancelar el mandado</Text>
						<View style={styles.buttonRow}>
							<PrimaryButton
								style={styles.rowButton}
								title="Rechazar"
								disabled={busy}
								onPress={() => run(async () => { await respondCancel(order.id, false); await reloadTrip(); })}
							/>
							<PrimaryButton
								style={{ ...styles.rowButton, width: "auto" as const, backgroundColor: colors.error }}
								title="Aceptar"
								disabled={busy}
								onPress={() =>
									confirm("Cancelar mandado", "El mandado se cancelará de común acuerdo.", () => respondCancel(order.id, true), "error")
								}
							/>
						</View>
					</Card>
				)}

				<OrderColumns
				left={<>
				{errand && <ErrandExtras orderId={order.id} status={order.status} />}


				{errand && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							{errandLabel(order.errandType).toUpperCase()}
						</Text>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>
							{order.errandDescription}
						</Text>
						{order.subtotal > 0 && order.errandPayment ? (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								{ERRAND_PAYMENT_LABEL[order.errandPayment]}
							</Text>
						) : null}
						{offer && order.pickupArea ? (
							<LinkRow
								icon="location-outline"
								text={order.pickupArea}
								color={colors.textPrimaryLight}
							/>
						) : null}
						{trip && trip.stops.length > 0 && (
							<ErrandStops
								trip={trip}
								viewer="driver"
								onRoute={
									mine
										? (address) =>
												setRouteTo({
													location: address === order.pickupAddress ? order.pickupLocation : undefined,
													text: address,
												})
										: undefined
								}
							/>
						)}
						{mine && trip?.stops[0]?.place === "client" && trip.stops[trip.stops.length - 1]?.place === "place" && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								Cobra la tarifa al recoger, en casa del cliente.
							</Text>
						)}
					</Card>
				)}

				{errand && mine && !!order.driverId && (order.status === "assigned" || order.status === "in_transit") && !!trip?.stops.some((s) => isValidGeo(s.location)) && (
					<OrderTrackingMap driverId={order.driverId} stops={trip?.stops} orderId={order.id} />
				)}
				{errand && mine && order.status === "delivered" && !!order.routeSnapshot && <RouteSnapshotMap snapshot={order.routeSnapshot} />}
				{/* Negocio: siempre; cliente: desde que acepto y solo mientras dura el pedido. */}
				{!errand && (
					<BusinessIdentityCard
						logoUrl={order.businessLogoUrl}
						name={order.businessName}
						subtitle="Negocio"
						contact={{
							onRoute: order.businessAddress || order.businessLocation ? () => setRouteTo(businessTarget) : undefined,
							onCall: order.businessPhone ? () => call(order.businessPhone) : undefined,
							onWhatsapp: order.businessPhone ? () => chat(order.businessPhone) : undefined,
						}}
					/>
				)}
				{!errand && mine && (
					<BusinessIdentityCard
						icon="person"
						name={order.clientName}
						subtitle="Cliente"
						contact={
							inFlight
								? {
										onRoute: () => setRouteTo(clientTarget),
										onCall: order.clientPhone ? () => call(order.clientPhone) : undefined,
										onWhatsapp: order.clientPhone ? () => chat(order.clientPhone) : undefined,
									}
								: undefined
						}
					/>
				)}
				{!errand && (
					<RouteCard
						steps={[
							{
								key: "pickup",
								label: "Recoger en",
								address: order.businessAddress || "Sin dirección",
								extra: <DistanceText km={fromBusiness} state={locState} hasTarget={isValidGeo(order.businessLocation)} />,
								done: order.status === "in_transit" || order.status === "delivered",
							},
							{
								key: "delivery",
								label: "Entregar a",
								// Antes de aceptar solo la zona (colonia, municipio, estado), sin mapa.
								address: mine ? order.deliveryAddress : order.deliveryArea || "—",
								extra: mine ? (
									<DistanceText km={fromClient} state={locState} hasTarget={isValidGeo(order.deliveryLocation)} />
								) : (
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
										La dirección exacta y los datos del cliente se muestran cuando aceptas el pedido.
									</Text>
								),
								done: order.status === "delivered",
							},
						]}
					>
						{mine && !!order.driverId && showsLiveRoute(order, "driver") && (
							<OrderTrackingMap driverId={order.driverId} stops={orderRouteStops(order, "driver", order.businessLocation)} />
						)}
						{mine && order.status === "delivered" && !cashReturnPending(order) && !!order.routeSnapshot && (
							<RouteSnapshotMap snapshot={order.routeSnapshot} />
						)}
					</RouteCard>
				)}
				{errand && mine && (
					<BusinessIdentityCard
						icon="person"
						name={order.clientName}
						subtitle="Cliente"
						contact={
							inFlight
								? {
										onRoute: () => setRouteTo(clientTarget),
										onCall: order.clientPhone ? () => call(order.clientPhone) : undefined,
										onWhatsapp: order.clientPhone ? () => chat(order.clientPhone) : undefined,
									}
								: undefined
						}
					>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{order.deliveryAddress}</Text>
						<DistanceText km={fromClient} state={locState} hasTarget={isValidGeo(order.deliveryLocation)} />
					</BusinessIdentityCard>
				)}
				{errand && !mine && (
					<Card colors={colors}>
						<Text style={[styles.cardTitle, { color: colors.textSecondaryLight }]}>CLIENTE</Text>
						{/* Antes de aceptar solo la zona (colonia, municipio, estado), sin mapa. */}
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{order.deliveryArea || "—"}</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
							La dirección exacta y los datos del cliente se muestran cuando aceptas el pedido.
						</Text>
					</Card>
				)}

				</>}
				right={<>
				{/* Los productos se ven solo después de aceptar. */}
				{!errand && mine && (
					<OrderItemsCard
						items={order.items.map((i) => ({
							id: i.id,
							quantity: i.quantity,
							name: i.productName,
							price: formatMoney(i.subtotal),
							modifiers: i.modifiers.map((m) => m.name),
							note: i.note,
						}))}
					>
						{order.items.length === 0 && <Text style={{ color: colors.textSecondaryLight }}>Cargando productos…</Text>}
						{!!order.notes && (
							<View style={[styles.notes, { backgroundColor: colors.inputBg }]}>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>Nota del cliente</Text>
								<Text style={{ color: colors.textPrimaryLight }}>{order.notes}</Text>
							</View>
						)}
						{!!order.driverNotes && (
							<View style={[styles.notes, { backgroundColor: colors.inputBg }]}>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>Nota para el repartidor</Text>
								<Text style={{ color: colors.textPrimaryLight }}>{order.driverNotes}</Text>
							</View>
						)}
					</OrderItemsCard>
				)}

				{!errand && !offer && showMoneyCard && (
					<PaymentSummaryCard
						rows={[
							{ label: "Subtotal", value: formatMoney(order.subtotal) },
							{ label: order.freeShipping ? "Envío (gratis para el cliente)" : "Envío", value: order.freeShipping ? "Gratis" : formatMoney(order.deliveryCost) },
							driverShare(order) > 0 && { label: order.paymentMethod === "card" ? "Tarifa del repartidor (Coco te la abona)" : "Tarifa del repartidor (te la quedas)", value: formatMoney(driverShare(order)) },
							driverShare(order) > 0 && order.paymentMethod === "cash" && { label: "Entregas al negocio", value: formatMoney(cashToBusiness(order)) },
							driverShare(order) > 0 && businessOwesDriver(order) > 0 && { label: "El negocio te debe", value: formatMoney(businessOwesDriver(order)), bold: true },
						]}
						highlight={{
							label: order.paymentMethod === "card" && toCollect === 0 ? "Pagado con tarjeta: cobras" : "Cobrar en efectivo",
							value: formatMoney(toCollect),
							caption: order.paymentMethod === "card" ? "El cliente ya pagó: no cobres nada." : order.paymentStatus === "paid" ? "Cobrado" : "Se cobra al cliente al entregar.",
							tone: order.paymentMethod === "card" ? "success" : "warning",
						}}
					>
						{cashDue && (
							<Text style={{ color: order.cashHandedAt ? colors.success : colors.warning, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
								{order.cashReportOpenAt
									? "Reportaste un problema con el efectivo. El administrador lo está revisando."
									: order.cashHandedAt
										? `Marcaste el efectivo como entregado. Falta que ${order.businessName} confirme que lo recibió.`
										: `Aún debes entregar ${formatMoney(cashToBusiness(order))} a ${order.businessName}.`}
							</Text>
						)}
					</PaymentSummaryCard>
				)}
				{(errand || offer) && showMoneyCard && (
				<Card colors={colors}>
					{errand ? (
						<>
							{!offer && (
								<Line
									label="Tarifa"
									value={formatMoney(order.deliveryCost)}
									colors={colors}
								/>
							)}
							{order.subtotal > 0 && (
								<Line
									label={
										order.errandPayment === "driver_picks_up"
											? "Dinero que recoges con el cliente"
											: "Dinero que adelantas"
									}
									value={formatMoney(order.subtotal)}
									colors={colors}
								/>
							)}
							{offer ? (
								<>
									<OfferInfo order={order} showTimer={false} />
									{order.paymentMethod === "card" && (
										<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
											Pagan la tarifa con tarjeta: se te abona menos la comisión.
										</Text>
									)}
								</>
							) : (
								<>
									<Line
										label="Cobrar en efectivo"
										value={formatMoney(toCollect)}
										bold
										colors={colors}
									/>
									<Text
										style={{
											color: colors.textSecondaryLight,
											fontSize: FontSize.xs,
										}}
									>
										{order.paymentMethod === "card" && order.paymentStatus !== "paid"
											? order.cardPaidAt
												? "La tarifa ya se pagó con tarjeta y se te abona menos la comisión."
												: "Espera a que el cliente pague la tarifa con tarjeta antes de empezar."
											: order.paymentStatus === "paid"
											? "Cobrado"
											: needsAdvance
												? "Ya tendrás el dinero del mandado; al entregar cobras solo la tarifa."
												: order.subtotal > 0
													? "Al entregar el cliente te paga la tarifa y te devuelve el dinero que adelantaste."
													: "Se cobra al cliente al entregar."}
									</Text>
								</>
							)}
						</>
					) : offer ? (
						<>
							{order.freeShipping && order.paymentMethod === "cash" && (
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.xs,
									}}
								>
									Envío gratis para el cliente: aun así te quedas con tu parte del
									efectivo que cobres.
								</Text>
							)}
							<OfferInfo order={order} showTimer={false} />
						</>
					) : (
						<>
							<Line
								label="Productos"
								value={formatMoney(order.subtotal)}
								colors={colors}
							/>
							<Line
								label={order.freeShipping ? "Envío (gratis para el cliente)" : "Envío"}
								value={formatMoney(order.deliveryCost)}
								colors={colors}
							/>
							<Line
								label={order.paymentMethod === "card" && toCollect === 0 ? "Pagado con tarjeta: cobras" : "Cobrar en efectivo"}
								value={formatMoney(toCollect)}
								bold
								colors={colors}
							/>
							{driverShare(order) > 0 && (
								<>
									<Line
										label={order.paymentMethod === "card" ? "Tu parte (Coco te la abona)" : "Tu parte (te la quedas)"}
										value={formatMoney(driverShare(order))}
										colors={colors}
									/>
									{order.paymentMethod === "cash" && (
										<Line
										label="Entregas al negocio"
										value={formatMoney(cashToBusiness(order))}
										colors={colors}
									/>
									)}
									{businessOwesDriver(order) > 0 && (
										<Line
											label="El negocio te debe"
											value={formatMoney(businessOwesDriver(order))}
											bold
											colors={colors}
										/>
									)}
								</>
							)}
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.xs,
								}}
							>
								{order.paymentMethod === "card"
									? "El cliente ya pagó: no cobres nada."
									: order.paymentStatus === "paid"
										? "Cobrado"
										: "Se cobra al cliente al entregar."}
							</Text>
					{cashDue && (
						<Text
							style={{
								color: order.cashHandedAt
									? colors.success
									: colors.warning,
								fontSize: FontSize.sm,
								fontWeight: FontWeight.semibold,
							}}
						>
							{order.cashReportOpenAt
								? "Reportaste un problema con el efectivo. El administrador lo está revisando."
								: order.cashHandedAt
									? `Marcaste el efectivo como entregado. Falta que ${order.businessName} confirme que lo recibió.`
									: `Aún debes entregar ${formatMoney(cashToBusiness(order))} a ${order.businessName}.`}
						</Text>
					)}
						</>
					)}
				</Card>
				)}

				{order.status === "in_transit" && (
					<>
						<Card colors={colors}>
							<Text
								style={[
									styles.cardTitle,
									{ color: colors.textSecondaryLight },
								]}
							>
								CALCULADORA DE CAMBIO
							</Text>
							<InputField
								money
								value={paid}
								onChangeText={setPaid}
								placeholder="¿Con cuánto paga el cliente?"
								keyboardType="decimal-pad"
								{...keys.next(0)}
								flush
							/>
							{paid.trim() !== "" && (
								<Text
									style={{
										color:
											change === null
												? colors.error
												: colors.success,
										fontSize: FontSize.lg,
										fontWeight: FontWeight.bold,
									}}
								>
									{change === null
										? "No alcanza para el total"
										: `Cambio: ${formatMoney(change)}`}
								</Text>
							)}
						</Card>
						{pinNeeded && (
							<Card colors={colors}>
								<Text
									style={[
										styles.cardTitle,
										{ color: colors.textSecondaryLight },
									]}
								>
									PIN DE ENTREGA
								</Text>
								<InputField
									value={pin}
									onChangeText={(t) =>
										setPin(t.replace(/\D/g, "").slice(0, 4))
									}
									placeholder="Pídeselo al cliente (4 dígitos)"
									keyboardType="number-pad"
									maxLength={4}
									{...keys.last(1)}
									flush
									error={pinMissing && pin.length < 4 ? "Escribe el PIN de 4 dígitos" : null}
								/>
								{errand ? (
									<>
										<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
											Pide el PIN a quien recibe. Si no te lo puede dar, avisa a soporte para que lo libere.
										</Text>
										<SecondaryButton title="No puedo confirmar con PIN" onPress={() => setReportingPin(true)} />
									</>
								) : null}
								{!errand && order.businessPhone ? (
									<>
										<Text
											style={{
												color: colors.textSecondaryLight,
												fontSize: FontSize.sm,
											}}
										>
											¿El cliente no recuerda el PIN? Llama al negocio para que lo libere y
											confirma la entrega sin código.
										</Text>
										<ContactButtons
											onCall={() => call(order.businessPhone)}
											onWhatsapp={() => chat(order.businessPhone)}
										/>
									</>
								) : null}
							</Card>
						)}
						{pinReleased && (
							<Card colors={colors}>
								<Text
									style={{
										color: colors.success,
										fontWeight: FontWeight.semibold,
									}}
								>
									{errand ? "Liberaron el PIN: confirma la entrega sin código." : "El negocio liberó el PIN: confirma la entrega sin código."}
								</Text>
							</Card>
						)}
					</>
				)}
				</>}
				/>
			</ScrollView>

			{/* Los botones de acción quedan flotando abajo; el scroll termina justo encima. */}
			{hasFooter && (() => {
				const assigned = order.status === "assigned";
				const pendingAdvance = assigned && needsAdvance && !advanceDone;
				// Sin ubicación el repartidor no tiene cómo probar que llegó: se le pide encenderla antes de salir.
				const leave = async () => {
					const problem = mapOn ? await locationProblem(true).catch(() => null) : null;
					confirm(
						"Salir a entregar",
						problem
							? "Tu ubicación está apagada. Si el negocio libera el PIN y no hay registro de que llegaste, la responsabilidad de la entrega será tuya."
							: "El negocio y el cliente verán que el pedido va en camino.",
						() => startDelivery(order.id),
						problem ? "error" : "primary",
					);
				};
				const runStep = () =>
					errand
						? confirm(errandStep.title, errandStep.message, async () => {
								await errandStep.action();
								await reloadTrip();
							})
						: void leave();
				const stepDisabled = errand ? errandStep.disabled : pendingAdvance;
				const stepTitle = errand ? errandStep.title : "Confirmar recolección";
				const collect = () =>
					confirm(
						"Recoger el dinero",
						`Pasa con el cliente y recibe ${formatMoney(order.subtotal)} en efectivo para el mandado. Confirma cuando lo tengas.`,
						() => collectAdvance(order.id),
					);
				// Antes de iniciar, el siguiente paso es iniciar; ya en marcha, cobrar el dinero si falta.
				const collectFirst = pendingAdvance && (!errand || !!trip?.started_at);
				const handOver = !!cashDue && !order.cashHandedAt && !order.cashReportOpenAt;

				const deliver = () =>
					confirm(
						"Confirmar entrega",
						order.paymentMethod === "card" && toCollect === 0
							? `¿Entregaste ${errand ? "el mandado" : "el pedido"}? Ya está pagado con tarjeta.`
							: `¿Entregaste ${errand ? "el mandado" : "el pedido"} y cobraste ${formatMoney(toCollect)} en efectivo?`,
						async () => {
							const ok = await confirmDelivery(order.id, pinNeeded ? pin : undefined);
							if (!ok) {
								throw new Error(
									errand
										? "El PIN no es correcto. Pídeselo de nuevo al cliente."
										: "El PIN no es correcto. Pídeselo de nuevo al cliente o llama al negocio para que lo libere.",
								);
							}
						},
					);
				const tryDeliver = () => {
					if (pinNeeded && pin.length < 4) {
						setPinMissing(true);
						return notice.show("error", "Escribe el PIN de 4 dígitos");
					}
					deliver();
				};
				const accept = () =>
					confirm(
						errand ? "Aceptar mandado" : "Aceptar pedido",
						errand
							? `Cobrarás una tarifa de ${formatMoney(order.deliveryCost)}${order.paymentMethod === "card" ? " (el cliente la paga con tarjeta y se te abona menos la comisión de Mercado Pago)" : ""}${
									order.subtotal > 0
										? order.errandPayment === "driver_picks_up"
											? ` y recogerás ${formatMoney(order.subtotal)} con el cliente antes de empezar`
											: ` y adelantarás ${formatMoney(order.subtotal)} de tu bolsillo`
										: ""
								}.`
							: order.paymentMethod === "card"
							? `Recogerás en ${order.businessName}. Está pagado con tarjeta: no cobras nada${order.driverType === "business" ? "" : ` y Coco te abona ${formatMoney(driverShare(order))}`}.`
							: `Recogerás en ${order.businessName}. Te quedas con ${formatMoney(driverShare(order))} del efectivo que cobres${order.freeShipping ? " (envío gratis para el cliente)" : ""}.`,
						() => acceptOffer(order.id),
					);

				return (
					<ActionBar
						notice={notice}
						onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
						deadline={offer ? order.offerExpiresAt : undefined}
						amount={
							offer
								? { label: errand ? "Tarifa" : "Tu parte", value: formatMoney(errand ? order.deliveryCost : driverShare(order)) }
								: assigned || order.status === "in_transit"
									? { label: "Por cobrar", value: formatMoney(toCollect) }
									: handOver
										? { label: "Por entregar al negocio", value: formatMoney(cashToBusiness(order)) }
										: undefined
						}
						primary={
							offer
								? { title: errand ? "Aceptar mandado" : "Aceptar pedido", loading: busy, onPress: accept }
								: assigned
									? collectFirst
										? { title: `Cobré ${formatMoney(order.subtotal)}`, loading: busy, onPress: collect }
										: { title: stepTitle, loading: busy, disabled: stepDisabled, onPress: runStep }
									: order.status === "in_transit"
										? { title: "Confirmar entrega", loading: busy, onPress: tryDeliver }
										: handOver
											? {
													title: "Entregué el efectivo",
													loading: busy,
													onPress: () =>
														confirm(
															"Entregar el efectivo",
															`¿Le entregaste ${formatMoney(cashToBusiness(order))} en efectivo a ${order.businessName}? El negocio deberá confirmarlo.`,
															() => handCash([order.id]),
														),
												}
											: undefined
						}
						actions={[
							offer &&
								errand && {
									label: order.myCounteroffer !== undefined ? "Retirar propuesta" : "Contraofertar",
									disabled: busy || (order.myCounteroffer === undefined && !trip),
									onPress: () => (order.myCounteroffer !== undefined ? run(() => withdrawCounterOffer(order.id)) : setCountering(true)),
								},
							pendingAdvance && collectFirst && !stepDisabled && { label: stepTitle, onPress: runStep },
							pendingAdvance && !collectFirst && { label: `Cobré ${formatMoney(order.subtotal)}`, onPress: collect },
							// Mandado «pasa por el dinero»: no se suelta (driver_release_order lo rechaza); un problema se reporta.
							assigned && !needsAdvance && !advanceDone && { label: "Soltar pedido", negative: true, onPress: () => setReleasing(true) },
						]}
					>
						{assigned && needsAdvance && advanceDone && (
							<Text style={{ color: colors.success, textAlign: "center", fontWeight: FontWeight.semibold }}>Dinero recogido ✓</Text>
						)}
						{offer && errand && order.myCounteroffer !== undefined && (
							<Text style={{ color: colors.textSecondaryLight, textAlign: "center", fontSize: FontSize.sm }}>
								Tu propuesta de {formatMoney(order.myCounteroffer)} espera la respuesta del cliente.
							</Text>
						)}
					</ActionBar>
				);
			})()}

			<MapPickerSheet
				target={routeTo}
				onClose={() => setRouteTo(null)}
				onOpen={open}
			/>
			<CounterOfferSheet
				visible={countering}
				proposedFee={order.deliveryCost}
				minFee={trip?.min_fee ?? 0}
				onCancel={() => setCountering(false)}
				onSubmit={(amount) => {
					setCountering(false);
					run(async () => {
						await counterOffer(order.id, amount);
						showDialog({
							title: "Propuesta enviada",
							message: "El cliente decidirá si acepta tu tarifa.",
							intent: "success",
						});
					});
				}}
			/>
			<ChoiceSheet
				visible={releasing}
				title="¿Por qué sueltas el pedido?"
				choices={RELEASE_REASONS}
				notePlaceholder="Cuéntale al negocio (obligatorio si es otro motivo)"
				noteRequiredFor="other"
				confirmLabel="Soltar pedido"
				destructive
				onCancel={() => setReleasing(false)}
				onConfirm={(choice, note) => {
					setReleasing(false);
					run(async () => {
						const label = RELEASE_LABELS[choice];
						await releaseOrder(
							order.id,
							note ? `${label}: ${note}` : label,
						);
						navigation.goBack();
					});
				}}
			/>
			<ChoiceSheet
				visible={reportingPin}
				title="¿Por qué no puedes confirmar con PIN?"
				choices={PIN_PROBLEMS}
				notePlaceholder="Cuéntale a soporte (obligatorio si es otro motivo)"
				noteRequiredFor="other"
				confirmLabel="Avisar a soporte"
				onCancel={() => setReportingPin(false)}
				onConfirm={(choice, note) => {
					setReportingPin(false);
					run(async () => {
						const label = PIN_PROBLEMS.find((p) => p.id === choice)?.label ?? "";
						await reportPinProblem(order.id, note ? `${label}: ${note}` : label);
						showDialog({
							title: "Reporte enviado",
							message: "Soporte revisará el PIN. Te avisaremos cuando lo libere; mientras tanto, no cierres el mandado.",
							intent: "success",
						});
					});
				}}
			/>
			<ChoiceSheet
				visible={reporting}
				title="¿Qué problema tienes?"
				choices={(errand ? ERRAND_PROBLEM_KINDS : PROBLEM_KINDS).map((k) => ({ ...k }))}
				notePlaceholder="Detalles (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel={errand ? "Avisar al cliente" : "Avisar al negocio"}
				onCancel={() => setReporting(false)}
				onConfirm={(kind, note) => {
					setReporting(false);
					run(async () => {
						await reportProblem(
							order.id,
							kind as ProblemKind,
							note || undefined,
						);
						showDialog({
							title: "Aviso enviado",
							message: errand ? "El cliente ya sabe del problema." : "El negocio ya sabe del problema.",
							intent: "success",
						});
					});
				}}
			/>
			<ChoiceSheet
				visible={reportingCash}
				title="¿Qué problema hay con el efectivo?"
				choices={cashProblemChoices("driver")}
				notePlaceholder="Cuéntale al administrador (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel="Enviar reporte"
				onCancel={() => setReportingCash(false)}
				onConfirm={(kind, note) => {
					setReportingCash(false);
					run(async () => {
						await reportCashProblem(order.id, kind, note || undefined);
						showDialog({
							title: "Reporte enviado",
							message: "El administrador revisará el caso y te avisará. Mientras tanto no podrás marcar el efectivo como entregado.",
							intent: "success",
						});
					});
				}}
			/>
		</SoftKeyboardAvoidingView>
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

/** Distancia desde el repartidor hasta un punto, como texto; explica por qué cuando no se puede calcular. */
const DistanceText = ({ km, state, hasTarget }: { km: number | null; state: "loading" | "ok" | "failed"; hasTarget: boolean }) => {
	const { colors } = useTheme();
	const text = !hasTarget
		? "Distancia no disponible"
		: km !== null
			? `A ${km.toFixed(1)} km de ti`
			: state === "loading"
				? "Calculando distancia…"
				: "Activa tu ubicación para ver la distancia";
	return (
		<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>{text}</Text>
	);
};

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
	buttonRow: {
		flexDirection: "row", justifyContent: "center", alignSelf: "center",
		gap: Spacing.sm,
		width: "100%",
		maxWidth: 420,
	},
	rowButton: { flex: 1, width: "auto" },
	// Botones flotando sobre el contenido, centrados abajo.
});
