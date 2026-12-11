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
import { useDialog } from "@coco/shared/providers/DialogContext";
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
import { ChoiceSheet } from "@/components/ChoiceSheet";
import { CounterOfferSheet } from "@/components/CounterOfferSheet";
import { fetchErrandSettings, type ErrandSettings } from "@/hooks/driverData";
import { useMyLocation } from "@/hooks/useMyLocation";
import {
	googleMapsUrl,
	haversineKm,
	isValidGeo,
	wazeUrl,
	whatsappUrl,
	type MapTarget,
} from "@/utils/geo";
import { changeFor, parseAmount } from "@/utils/money";
import {
	amountToCollect,
	ERRAND_PAYMENT_LABEL,
	ERRAND_TYPE_LABEL,
	driverShare,
	cashToBusiness,
	businessOwesDriver,
	formatMoney,
	formatTimeAgo,
	isErrand,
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

export const OrderDetailScreen = ({ route, navigation }: any) => {
	const { orderId } = route.params as { orderId: string };
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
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
	} = useDriverActions();
	const supabase = useSupabaseContext();
	const { location: here, locate } = useMyLocation();
	const [busy, setBusy] = useState(false);
	const [releasing, setReleasing] = useState(false);
	const [reporting, setReporting] = useState(false);
	const [paid, setPaid] = useState("");
	const [pin, setPin] = useState("");
	const [countering, setCountering] = useState(false);
	const [errandSettings, setErrandSettings] = useState<ErrandSettings | null>(null);

	// Mínimos de tarifa que fija el administrador; solo hacen falta para contraofertar.
	const isErrandOffer = !!order && isErrand(order) && isOffer(order);
	// El PIN se pide si el pedido lo exige y el negocio no lo liberó (el cliente no lo recordaba).
	const pinNeeded = !!order && order.pinRequired && !order.pinReleasedAt;
	const pinReleased = !!order && order.pinRequired && !!order.pinReleasedAt;
	useEffect(() => {
		if (!isErrandOffer) return;
		fetchErrandSettings(supabase)
			.then(setErrandSettings)
			.catch((err) => console.error("Error cargando configuración:", err));
	}, [isErrandOffer, supabase]);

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
	const fromHere =
		here && isValidGeo(order.businessLocation)
			? haversineKm(here, order.businessLocation)
			: null;
	const errand = isErrand(order);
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

				{errand && (
					<Card colors={colors}>
						<Text
							style={[
								styles.cardTitle,
								{ color: colors.textSecondaryLight },
							]}
						>
							{(order.errandType
								? ERRAND_TYPE_LABEL[order.errandType]
								: "Mandado"
							).toUpperCase()}
						</Text>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>
							{order.errandDescription}
						</Text>
						{order.subtotal > 0 && order.errandPayment ? (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								{ERRAND_PAYMENT_LABEL[order.errandPayment]}
							</Text>
						) : null}
						{mine && order.pickupAddress ? (
							<>
								<LinkRow
									icon="flag-outline"
									text={order.pickupAddress}
									color={colors.textPrimaryLight}
									onPress={() =>
										open(
											googleMapsUrl({
												location: order.pickupLocation,
												text: order.pickupAddress,
											}),
										)
									}
									action="Cómo llegar"
									actionColor={colors.driverBg}
								/>
								<LinkRow
									icon="car-outline"
									text="Abrir en Waze"
									color={colors.textSecondaryLight}
									onPress={() =>
										open(
											wazeUrl({
												location: order.pickupLocation,
												text: order.pickupAddress,
											}),
										)
									}
								/>
							</>
						) : null}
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
					{order.businessPhone ? (
						<LinkRow
							icon="call-outline"
							text={order.businessPhone}
							color={colors.driverBg}
							onPress={() => call(order.businessPhone)}
							action="WhatsApp"
							actionColor={colors.success}
							onAction={() => chat(order.businessPhone)}
						/>
					) : null}
					<LinkRow
						icon="storefront-outline"
						text={order.businessAddress || "Sin dirección"}
						color={colors.textPrimaryLight}
						onPress={
							order.businessAddress || order.businessLocation
								? () => open(googleMapsUrl(businessTarget))
								: undefined
						}
						action="Cómo llegar"
						actionColor={colors.driverBg}
					/>
					{(order.businessAddress || order.businessLocation) && (
						<LinkRow
							icon="car-outline"
							text="Abrir en Waze"
							color={colors.textSecondaryLight}
							onPress={() => open(wazeUrl(businessTarget))}
						/>
					)}
					{order.businessLocation && (
						<TouchableOpacity onPress={locate}>
							<Text
								style={{
									color: colors.driverBg,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.semibold,
								}}
							>
								{fromHere !== null
									? `A ${fromHere.toFixed(1)} km de ti`
									: "¿A qué distancia estoy?"}
							</Text>
						</TouchableOpacity>
					)}
				</Card>
				)}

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
								action="WhatsApp"
								actionColor={colors.success}
								onAction={() => chat(order.clientPhone)}
							/>
						) : null}
						<LinkRow
							icon="location-outline"
							text={order.deliveryAddress}
							color={colors.textPrimaryLight}
							onPress={() => open(googleMapsUrl(clientTarget))}
							action="Cómo llegar"
							actionColor={colors.driverBg}
						/>
						<LinkRow
							icon="car-outline"
							text="Abrir en Waze"
							color={colors.textSecondaryLight}
							onPress={() => open(wazeUrl(clientTarget))}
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

				{!errand && (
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
				)}

				<Card colors={colors}>
					{errand ? (
						<>
							<Line
								label={offer ? "Tarifa propuesta" : "Tarifa"}
								value={formatMoney(order.deliveryCost)}
								bold={offer}
								colors={colors}
							/>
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
								<OfferInfo order={order} />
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
							<Line
								label="Tu parte del envío"
								value={formatMoney(driverShare(order))}
								bold
								colors={colors}
							/>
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
							<OfferInfo order={order} />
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
						</>
					)}
				</Card>

				{offer && (
					<PrimaryButton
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
				)}

				{offer && errand && (
					<View style={{ gap: Spacing.xs }}>
						{order.myCounteroffer !== undefined ? (
							<>
								<Text
									style={{
										color: colors.textSecondaryLight,
										textAlign: "center",
										fontSize: FontSize.sm,
									}}
								>
									Tu propuesta de {formatMoney(order.myCounteroffer)} espera la
									respuesta del cliente.
								</Text>
								<TouchableOpacity
									style={styles.secondary}
									disabled={busy}
									onPress={() =>
										run(() => withdrawCounterOffer(order.id))
									}
								>
									<Text
										style={{
											color: colors.error,
											fontWeight: FontWeight.semibold,
										}}
									>
										Retirar propuesta
									</Text>
								</TouchableOpacity>
							</>
						) : (
							<TouchableOpacity
								style={styles.secondary}
								disabled={busy || !errandSettings}
								onPress={() => setCountering(true)}
							>
								<Text
									style={{
										color: colors.driverBg,
										fontWeight: FontWeight.semibold,
									}}
								>
									Contraofertar tarifa
								</Text>
							</TouchableOpacity>
						)}
					</View>
				)}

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
						<PrimaryButton
							title={
								errand
									? "Ya hice el mandado · Salir a entregar"
									: "Ya recogí el pedido · Salir a entregar"
							}
							loading={busy}
							disabled={needsAdvance && !advanceDone}
							onPress={() =>
								confirm(
									"Salir a entregar",
									errand
										? "El cliente verá que ya vas de regreso con su mandado."
										: "El negocio y el cliente verán que el pedido va en camino.",
									() => startDelivery(order.id),
								)
							}
						/>
						{/* Mandado «pasa por el dinero»: no se suelta ni antes de recoger el adelanto ni después
						    (driver_release_order lo rechaza); un problema se reporta. */}
						{!needsAdvance && !advanceDone && (
							<TouchableOpacity
								style={styles.secondary}
								disabled={busy}
								onPress={() => setReleasing(true)}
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
						)}
					</>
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
										<LinkRow
											icon="call-outline"
											text={`Llamar a ${order.businessName}`}
											color={colors.driverBg}
											onPress={() => call(order.businessPhone)}
											action="WhatsApp"
											actionColor={colors.success}
											onAction={() => chat(order.businessPhone)}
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
					</>
				)}

				{(order.status === "assigned" ||
					order.status === "in_transit") && (
					<TouchableOpacity
						style={styles.secondary}
						disabled={busy}
						onPress={() => setReporting(true)}
					>
						<Text
							style={{
								color: colors.textSecondaryLight,
								fontWeight: FontWeight.semibold,
							}}
						>
							Reportar un problema
						</Text>
					</TouchableOpacity>
				)}
			</ScrollView>

			<CounterOfferSheet
				visible={countering}
				proposedFee={order.deliveryCost}
				minFee={
					errandSettings && order.errandType
						? errandSettings.minFee[order.errandType]
						: 0
				}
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
				choices={PROBLEM_KINDS.map((k) => ({ ...k }))}
				notePlaceholder="Detalles (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel="Avisar al negocio"
				onCancel={() => setReporting(false)}
				onConfirm={(kind, note) => {
					setReporting(false);
					run(async () => {
						await reportProblem(
							order.id,
							kind as (typeof PROBLEM_KINDS)[number]["id"],
							note || undefined,
						);
						showDialog({
							title: "Aviso enviado",
							message: "El negocio ya sabe del problema.",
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

const LinkRow = ({
	icon,
	text,
	color,
	onPress,
	action,
	actionColor,
	onAction,
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	text: string;
	color: string;
	onPress?: () => void;
	action?: string;
	actionColor?: string;
	// Si se indica, la acción es un botón aparte (ej. WhatsApp junto a la llamada).
	onAction?: () => void;
}) => (
	<View style={styles.linkRow}>
		<TouchableOpacity
			style={[styles.linkRow, { flex: 1 }]}
			onPress={onPress}
			disabled={!onPress}
			activeOpacity={0.6}
		>
			<Ionicons name={icon} size={16} color={color} />
			<Text style={{ color, fontSize: FontSize.md, flex: 1 }}>{text}</Text>
			{action && onPress && !onAction ? (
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
		{action && onAction ? (
			<TouchableOpacity onPress={onAction} hitSlop={8}>
				<Text
					style={{
						color: actionColor,
						fontSize: FontSize.sm,
						fontWeight: FontWeight.semibold,
					}}
				>
					{action}
				</Text>
			</TouchableOpacity>
		) : null}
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
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		fontSize: FontSize.md,
	},
});
