import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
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
import { Text, TextInput } from "@coco/shared/components/Typography";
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
import { cashProblemChoices } from "@coco/shared/utils/cashReport";
import { CounterOfferSheet } from "@/components/CounterOfferSheet";
import { ErrandStops } from "@coco/shared/components/ErrandStops";
import { useErrandTrip } from "@coco/shared/hooks/useErrandTrip";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useMyLocation } from "@/hooks/useMyLocation";
import { useCountdown } from "@/hooks/useCountdown";
import { formatCountdown } from "@/utils/countdown";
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
	const remaining = useCountdown(order?.offerExpiresAt);
	const [releasing, setReleasing] = useState(false);
	const [reporting, setReporting] = useState(false);
	const [reportingCash, setReportingCash] = useState(false);
	const [paid, setPaid] = useState("");
	const [pin, setPin] = useState("");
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
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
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
								name="alert-circle-outline"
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

				{!errand && (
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
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>
						{order.businessAddress || "Sin dirección"}
					</Text>
					<DistanceText km={fromBusiness} state={locState} hasTarget={isValidGeo(order.businessLocation)} />
					<ContactButtons
						role="driver"
						onRoute={
							order.businessAddress || order.businessLocation
								? () => setRouteTo(businessTarget)
								: undefined
						}
						onCall={order.businessPhone ? () => call(order.businessPhone) : undefined}
						onWhatsapp={order.businessPhone ? () => chat(order.businessPhone) : undefined}
					/>
				</Card>
				)}

				<Card colors={colors}>
					<Text
						style={[
							styles.cardTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						{errand ? "CLIENTE" : "ENTREGAR A"}
					</Text>
					{mine && (
						<Text
							style={[
								styles.strong,
								{ color: colors.textPrimaryLight },
							]}
						>
							{order.clientName}
						</Text>
					)}
					{/* Antes de aceptar solo la zona (colonia, municipio, estado), sin mapa. */}
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>
						{mine ? order.deliveryAddress : order.deliveryArea || "—"}
					</Text>
					{mine && (
						<>
							<DistanceText km={fromClient} state={locState} hasTarget={isValidGeo(order.deliveryLocation)} />
							<ContactButtons
								role="driver"
								onRoute={() => setRouteTo(clientTarget)}
								onCall={order.clientPhone ? () => call(order.clientPhone) : undefined}
								onWhatsapp={order.clientPhone ? () => chat(order.clientPhone) : undefined}
							/>
						</>
					)}
					{!mine && (
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontSize: FontSize.xs,
							}}
						>
							La dirección exacta y los datos del cliente se muestran
							cuando aceptas el pedido.
						</Text>
					)}
				</Card>

				{/* Los productos se ven solo después de aceptar. */}
				{!errand && mine && (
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
					{mine && order.driverNotes ? (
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
								Nota para el repartidor
							</Text>
							<Text style={{ color: colors.textPrimaryLight }}>
								{order.driverNotes}
							</Text>
						</View>
					) : null}
				</Card>
				)}

				{showMoneyCard && (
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
								<OfferInfo order={order} showTimer={false} />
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
										{order.paymentStatus === "paid"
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
							{order.freeShipping && (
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
								label="Cobrar en efectivo"
								value={formatMoney(order.total)}
								bold
								colors={colors}
							/>
							{driverShare(order) > 0 && (
								<>
									<Line
										label="Tu parte (te la quedas)"
										value={formatMoney(driverShare(order))}
										colors={colors}
									/>
									<Line
										label="Entregas al negocio"
										value={formatMoney(cashToBusiness(order))}
										colors={colors}
									/>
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
								{order.paymentStatus === "paid"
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
							<TextInput
								value={paid}
								onChangeText={setPaid}
								placeholder="¿Con cuánto paga el cliente?"
								placeholderTextColor={colors.textSecondaryLight}
								keyboardType="decimal-pad"
								{...keys.next(0)}
								style={[
									styles.input,
									{
										color: colors.textPrimaryLight,
										borderColor: colors.borderLight,
									},
								]}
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
								<TextInput
									value={pin}
									onChangeText={(t) =>
										setPin(t.replace(/\D/g, "").slice(0, 4))
									}
									placeholder="Pídeselo al cliente (4 dígitos)"
									placeholderTextColor={colors.textSecondaryLight}
									keyboardType="number-pad"
									maxLength={4}
									{...keys.last(1)}
									style={[
										styles.input,
										{
											color: colors.textPrimaryLight,
											borderColor: colors.borderLight,
										},
									]}
								/>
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
											role="driver"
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
									El negocio liberó el PIN: confirma la entrega sin código.
								</Text>
							</Card>
						)}
					</>
				)}
			</ScrollView>

			{/* Los botones de acción quedan flotando abajo; el scroll termina justo encima. */}
			{hasFooter && (
				<View
					style={[
						styles.footer,
						// Fondo propio: los botones principales no flotan sobre el contenido que pasa por debajo.
						{ backgroundColor: colors.backgroundLight, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
						{ paddingBottom: insets.bottom + Spacing.sm },
					]}
					onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
				>
					{order.status === "assigned" && (
						<>
							{needsAdvance && !advanceDone && (
								<PrimaryButton
									title={`Ya recogí el dinero (${formatMoney(order.subtotal)})`}
									loading={busy}
									onPress={() =>
										confirm(
											"Recoger el dinero",
											`Pasa con el cliente y recibe ${formatMoney(order.subtotal)} en efectivo para el mandado. Confirma cuando lo tengas.`,
											() => collectAdvance(order.id),
										)
									}
								/>
							)}
							{needsAdvance && advanceDone && (
								<Text
									style={{
										color: colors.success,
										textAlign: "center",
										fontWeight: FontWeight.semibold,
									}}
								>
									Dinero recogido ✓
								</Text>
							)}
							{/* Mandado «pasa por el dinero»: no se suelta ni antes de recoger el adelanto ni después
							    (driver_release_order lo rechaza); un problema se reporta. */}
							<View style={styles.buttonRow}>
								{!needsAdvance && !advanceDone && (
									<TouchableOpacity
										style={[
										styles.outlined,
										isTablet && styles.outlinedWide,
										{
											borderColor: colors.error,
											backgroundColor: colors.surfaceLight,
										},
									]}
										disabled={busy}
										onPress={() => setReleasing(true)}
										accessibilityRole="button"
										accessibilityLabel="Soltar pedido"
									>
										{isTablet ? (
										<Text
											style={{
												color: colors.error,
												fontWeight: FontWeight.semibold,
											}}
										>
											Soltar pedido
										</Text>
									) : (
										<Ionicons name="close" size={24} color={colors.error} />
									)}
									</TouchableOpacity>
								)}
								<PrimaryButton
									style={styles.rowButton}
									title={errand ? errandStep.title : "Confirmar recolección"}
									loading={busy}
									disabled={errand ? errandStep.disabled : needsAdvance && !advanceDone}
									onPress={() =>
										errand
											? confirm(errandStep.title, errandStep.message, async () => {
													await errandStep.action();
													await reloadTrip();
												})
											: confirm(
													"Salir a entregar",
													"El negocio y el cliente verán que el pedido va en camino.",
													() => startDelivery(order.id),
												)
									}
								/>
							</View>
						</>
					)}
					{order.status === "in_transit" && (
						<PrimaryButton
							title="Confirmar entrega"
							loading={busy}
							onPress={() =>
								confirm(
									"Confirmar entrega",
									`¿Entregaste ${errand ? "el mandado" : "el pedido"} y cobraste ${formatMoney(toCollect)} en efectivo?`,
									async () => {
										const ok = await confirmDelivery(
											order.id,
											pinNeeded ? pin : undefined,
										);
										if (!ok) {
											throw new Error(
												errand
														? "El PIN no es correcto. Pídeselo de nuevo al cliente."
														: "El PIN no es correcto. Pídeselo de nuevo al cliente o llama al negocio para que lo libere.",
											);
										}
									},
								)
							}
						/>
					)}
					{cashDue && !order.cashHandedAt && !order.cashReportOpenAt && (
						<PrimaryButton
							title="Ya entregué el efectivo"
							loading={busy}
							onPress={() =>
								confirm(
									"Entregar el efectivo",
									`¿Le entregaste ${formatMoney(cashToBusiness(order))} en efectivo a ${order.businessName}? El negocio deberá confirmarlo.`,
									() => handCash([order.id]),
								)
							}
						/>
					)}
					{offer && (
						<>
							{/* Cuánto ganas y cuánto queda para decidir, encima de los botones. */}
							<View style={styles.offerSummary}>
								<View style={{ flex: 1 }}>
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
										{errand ? "Tarifa" : "Tu parte"}
									</Text>
									<Text style={[styles.offerAmount, { color: colors.textPrimaryLight }]}>
										{formatMoney(errand ? order.deliveryCost : driverShare(order))}
									</Text>
								</View>
								{remaining !== null && (
									<View style={[styles.offerTimer, { backgroundColor: colors.warningLight }]}>
										<Ionicons name="timer-outline" size={18} color={colors.warning} />
										<Text style={[styles.strong, { color: colors.textPrimaryLight, fontVariant: ["tabular-nums"] }]}>{formatCountdown(remaining)}</Text>
									</View>
								)}
							</View>
							{errand && order.myCounteroffer !== undefined && (
								<Text style={{ color: colors.textSecondaryLight, textAlign: "center", fontSize: FontSize.sm }}>
									Tu propuesta de {formatMoney(order.myCounteroffer)} espera la respuesta del cliente.
								</Text>
							)}
							<View style={styles.buttonRow}>
								{errand && (
									<SecondaryButton
										style={styles.rowButton}
										title={order.myCounteroffer !== undefined ? "Retirar propuesta" : "Contraofertar"}
										disabled={busy || (order.myCounteroffer === undefined && !trip)}
										onPress={() =>
											order.myCounteroffer !== undefined
												? run(() => withdrawCounterOffer(order.id))
												: setCountering(true)
										}
									/>
								)}
								<PrimaryButton
									style={styles.rowButton}
									title={errand ? "Aceptar mandado" : "Aceptar pedido"}
									loading={busy}
								onPress={() =>
									confirm(
										errand ? "Aceptar mandado" : "Aceptar pedido",
										errand
											? `Cobrarás una tarifa de ${formatMoney(order.deliveryCost)}${
													order.subtotal > 0
														? order.errandPayment === "driver_picks_up"
															? ` y recogerás ${formatMoney(order.subtotal)} con el cliente antes de empezar`
															: ` y adelantarás ${formatMoney(order.subtotal)} de tu bolsillo`
														: ""
												}.`
											: `Recogerás en ${order.businessName}. Te quedas con ${formatMoney(driverShare(order))} del efectivo que cobres${order.freeShipping ? " (envío gratis para el cliente)" : ""}.`,
										() => acceptOffer(order.id),
									)
								}
								/>
							</View>
						</>
					)}
				</View>
			)}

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
	outlinedWide: { width: "auto", paddingHorizontal: Spacing.md },
	buttonRow: {
		flexDirection: "row", justifyContent: "center", alignSelf: "center",
		gap: Spacing.sm,
		width: "100%",
		maxWidth: 420,
	},
	rowButton: { flex: 1, width: "auto" },
	offerSummary: { flexDirection: "row", alignItems: "center", alignSelf: "center", width: "100%", maxWidth: 420, gap: Spacing.sm },
	offerAmount: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	offerTimer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minWidth: 104, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
	outlined: {
		width: 48,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 48,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	// Botones flotando sobre el contenido, centrados abajo.
	footer: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		alignItems: "center",
		// Mismo aire (8) entre botones, arriba y abajo.
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.sm,
		gap: Spacing.sm,
	},
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		fontSize: FontSize.md,
	},
});
