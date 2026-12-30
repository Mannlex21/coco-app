import { mixedPreorderNote } from "@/utils/cartItem";
import { lineText, measuredLine } from "@coco/shared/core/productOptions";
import { ToggleField } from "@coco/shared/components/ToggleField";
import { useStampCards } from "@coco/shared/hooks/supabase/useStampCards";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { SelectField } from "@coco/shared/components/SelectField";
import { Dock, PAGE, PageColumn, Split } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	Keyboard,
	Linking,
	ActivityIndicator,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { CASH_PAYMENT_NOTES, FULFILLMENT_LABELS, SERVICE_PLACE_LABELS } from "@coco/shared/constants";
import { cartItemUnitPrice, useAppStore } from "@coco/shared/hooks/useAppStore";
import { isTrackable } from "@/utils/tracking";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useDialog } from "@coco/shared/providers";
import { MapPickerSheet } from "@coco/shared/components/MapPickerSheet";
import type { MapTarget } from "@coco/shared/utils/maps";
import { NoteButton } from "@coco/shared/components/NoteButton";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SchedulePicker } from "@coco/shared/components/SchedulePicker";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { ServiceSlotPicker } from "@coco/shared/components/ServiceSlotPicker";
import { CocoLoader, finishLoaderCycle } from "@coco/shared/components/CocoLoader";
import { isNetworkError } from "@coco/shared/utils/friendlyError";
import { newRequestId } from "@coco/shared/utils/uuid";
import { PaySheet, type Card } from "@coco/shared/components/PaySheet";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useOrderCardPayment } from "@/hooks/useOrderCardPayment";
import { CartBusinessCard } from "@/components/CartBusinessCard";
import { PaymentMethod } from "@/components/PaymentMethod";
import { AddressSheet } from "@/components/AddressSheet";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import { PREVIOUS_ORDER_DIALOG, PreviousOrderError, PriceChangedError, useClientActions } from "@/hooks/clientOrders";
import { formatAppointment, formatMoney } from "@/utils/orderUi";

type Fulfillment = "delivery" | "pickup" | "service";

export const CheckoutScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	// En pantalla ancha el resumen y el botón van en el panel de la derecha.
	const wide = useIsWide();
	const { showDialog } = useDialog();
	const { createOrder, bookService, cancelOrder, reload } = useClientActions();
	const cardPayment = useOrderCardPayment();
	const clearCart = useAppStore((s) => s.clearCart);

	const isService = (useRoute<any>().params as { kind?: "product" | "service" } | undefined)?.kind === "service";
	const cart = useAppStore((s) => (isService ? s.serviceCart : s.cart));
	const updateCartPrices = useAppStore((s) => s.updateCartPrices);
	const businessId = useAppStore((s) => (isService ? s.serviceBusinessId : s.cartBusinessId));
	const user = useAppStore((s) => s.user);
	const currentAddress = useAddressStore(selectCurrentAddress);
	const { business, loading } = useBusinessById(businessId);
	const { cards: stampCards } = useStampCards(businessId ?? null);
	const reward = stampCards?.[0]?.reward;
	const [wantsReward, setWantsReward] = useState(false);

	const options = useMemo<Fulfillment[]>(() => {
		if (!business) return [];
		return isService
			? business.fulfillmentModes.filter((m) => m === "service")
			: business.fulfillmentModes.filter((m) => m !== "service");
	}, [business, isService]);

	const [chosen, setChosen] = useState<Fulfillment | null>(null);
	const fulfillment = chosen && options.includes(chosen) ? chosen : options[0];
	const [addressOpen, setAddressOpen] = useState(false);
	const [routeTo, setRouteTo] = useState<MapTarget | null>(null);
	const notes = useAppStore((s) => (isService ? s.serviceNote : s.cartNote));
	const setNotes = useAppStore((s) => (isService ? s.setServiceNote : s.setCartNote));
	const driverNotes = useAppStore((s) => s.cartDriverNote);
	const setDriverNotes = useAppStore((s) => s.setCartDriverNote);
	const [place, setPlace] = useState<"at_business" | "at_client" | null>(null);
	const [at, setAt] = useState<Date | null>(null);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	// Encargos: fecha y hora elegidas y, si algún producto lo pide, el archivo o la receta.
	const [when, setWhen] = useState<Date | null>(null);
	const [scheduleOpen, setScheduleOpen] = useState(false);
	const [file, setFile] = useState<{ uri: string; name: string } | null>(null);
	// Misma marca en los reintentos tras una falla de red: si el primer intento sí llegó, la base devuelve ese pedido.
	const requestId = useRef(newRequestId());
	// Con tarjeta se cobra aquí mismo: el pedido se crea al abrir el formulario y, si no se paga, se descarta.
	const [paying, setPaying] = useState(false);
	const cardOrder = useRef<{ id: string; paid: boolean } | null>(null);
	const [discarding, setDiscarding] = useState(false);
	const form = useFormErrors();
	const pay = usePlatformSettings("pay_");
	const [methodChoice, setMethodChoice] = useState<"cash" | "card">("cash");

	// El envío lo calcula la base (tarifa del admin o la del negocio, y envío gratis por monto mínimo).
	const supabase = useSupabaseContext();
	// Tarifa de la pareja de zonas (negocio ↔ dirección elegida); `unavailable` = sin envío ahí.
	// Es la ÚNICA fuente del envío en pantalla (sin respaldo local: el costo depende del municipio de entrega).
	const [quote, setQuote] = useState<{ deliveryCost: number; freeShipping: boolean; unavailable: string | null } | null>(null);
	const [quoteFailed, setQuoteFailed] = useState(false);
	const [quoteAttempt, setQuoteAttempt] = useState(0);
	const cartSubtotal = cart.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const addressId = currentAddress?.id ?? null;
	useEffect(() => {
		setQuote(null);
		setQuoteFailed(false);
		if (!business || fulfillment !== "delivery" || !addressId) return;
		let cancelled = false;
		supabase
			.rpc("delivery_quote", { p_business: business.id, p_fulfillment: "delivery", p_subtotal: cartSubtotal, p_address_id: addressId })
			.then(({ data, error }) => {
				if (cancelled) return;
				const row = data?.[0];
				if (error || !row) {
					if (error) console.error("Error cotizando el envío:", error);
					setQuoteFailed(true);
					return;
				}
				setQuote({ deliveryCost: Number(row.delivery_cost ?? 0), freeShipping: row.free_shipping, unavailable: row.unavailable });
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, business?.id, fulfillment, cartSubtotal, addressId, quoteAttempt]);

	// El velo del loader es hermano estable de la pantalla: al confirmar, el pedido vacía el carrito antes de abrir
	// el detalle y la pantalla cambia de rama, pero el velo (que cubre todo) sigue siendo el mismo y no reinicia.
	const loader = <CocoLoader overlay visible={submitting} color={colors.clientBg} label={fulfillment === "service" ? "Solicitando tu cita…" : "Enviando tu pedido…"} />;

	if (!business || cart.length === 0) {
		return (
			<View style={styles.flex}>
				<View style={[styles.center, { backgroundColor: colors.backgroundLight }]}>
					{loading ? <ActivityIndicator color={colors.clientBg} /> : <Text style={{ color: colors.textSecondaryLight }}>Tu carrito está vacío.</Text>}
					<Text accessibilityRole="button" onPress={() => navigation.goBack()} style={{ color: colors.clientBg, marginTop: Spacing.md, fontWeight: FontWeight.bold }}>
						Volver
					</Text>
				</View>
				{loader}
			</View>
		);
	}

	const addressValue = currentAddress?.address ?? "";
	const servicePlace = place && business.servicePlaces.includes(place) ? place : business.servicePlaces[0];
	const subtotal = cart.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const deliveryCost = fulfillment === "delivery" && quote && !quote.unavailable ? quote.deliveryCost : 0;
	// Premio de sellos: la base calcula el monto final; aquí solo se anticipa.
	// El de producto descuenta una pieza (sin extras) y pide que vaya en el pedido.
	const rewardLines = reward?.productId ? cart.filter((i) => i.productId === reward.productId) : null;
	const rewardMissing = rewardLines?.length === 0;
	const useReward = wantsReward && !!reward && !rewardMissing;
	// shortcut: con envío gratis la base puede recortar el premio para cubrir al repartidor y aquí se ve completo.
	const rewardValue = !reward || rewardMissing ? 0 : rewardLines ? Math.min(...rewardLines.map((i) => cartItemUnitPrice(i) - i.modifiers.reduce((sum, m) => sum + m.price, 0))) : reward.amount;
	const discount = useReward ? Math.min(rewardValue, subtotal) : 0;
	const total = subtotal - discount + deliveryCost;
	// El apartado nunca supera el subtotal (lo mismo que aplica la base al crear la cita).
	// El admin puede apagar la transferencia: sin ella no se pide nada por adelantado.
	const asksDeposit = business.depositRequired && pay?.pay_service_transfer !== 0;
	const depositDue = asksDeposit ? Math.min(business.depositAmount, subtotal - discount) : 0;
	const needsAddress = fulfillment === "delivery" || (fulfillment === "service" && servicePlace === "at_client");
	const duration = cart.reduce((sum, i) => sum + (i.durationMinutes ?? business.serviceSlotMinutes) * i.quantity, 0);
	const estimate = cart.some((i) => i.isEstimate);
	// El mayor tiempo de anticipación manda; 0 = se pide para ahora.
	const leadHours = isService ? 0 : Math.max(0, ...cart.map((i) => i.leadTimeHours ?? 0));
	const scheduled = leadHours > 0;
	// Con tarjeta se paga todo de una vez: no hay anticipo aparte.
	const paymentMethod =
		!isService && business.acceptsCard && pay?.pay_order_card === 1 && (methodChoice === "card" || pay.pay_order_cash === 0)
			? "card"
			: "cash";
	const preorderDeposit =
		scheduled && paymentMethod === "cash" && pay?.pay_order_transfer !== 0 ? Math.round((subtotal - discount) * business.preorderDepositPercent) / 100 : 0;
	// Renglón al que le falta su archivo obligatorio (p. ej. se agregó antes de que el negocio lo pidiera).
	const missingFile = isService ? undefined : cart.find((i) => (i.attachmentRequired ?? !!i.attachmentKind) && !i.attachments?.length);
	const hasPhone = (user?.phone ?? "").replace(/\D/g, "").length >= 10;

	// Lo que impide confirmar; la base vuelve a validarlo todo al crear el pedido.
	// `blocker` no depende de un campo; el resto se marca en su lugar (en el orden de la pantalla).
	const quoted = fulfillment === "delivery" && !!currentAddress;
	const blocker = (() => {
		if (!fulfillment) return "Este negocio no ofrece una forma de entrega para tu carrito.";
		if (business.status !== "active") return "Este negocio no está disponible.";
		if (fulfillment !== "service" && !scheduled && !business.isOpen) return "El negocio está cerrado por ahora.";
		if (!isService && subtotal < business.minOrder) return `El pedido mínimo es ${formatMoney(business.minOrder)}.`;
		if (paymentMethod === "card" && discount > 0 && total <= 0) return "Con tu premio no queda nada por cobrar: elige pago en efectivo.";
		if (quoted && quoteFailed) return "No se pudo calcular el envío. Revisa tu conexión y toca «Reintentar».";
		if (quoted && !quote) return "Calculando el costo de envío…";
		return null;
	})();
	const { errorOf, validate } = form.check({
		phone: !hasPhone && "Agrega tu teléfono",
		at: fulfillment === "service" && !at && "Elige la fecha y hora de tu cita",
		when: scheduled && !when && "Elige para cuándo quieres tu encargo",
		address: needsAddress && (!currentAddress ? "Elige o agrega tu dirección" : quoted && quote?.unavailable),
		file: missingFile && `Abre «${missingFile.productName}» y adjunta: ${missingFile.attachmentLabel ?? "tu archivo"}`,
	});

	/** Sube los archivos y crea el pedido o la cita. */
	const placeOrder = async () => {
		// Cada archivo se sube una vez aunque lo usen varios renglones; reintentar lo vuelve a escribir en su sitio.
		const attachmentPaths: Record<string, string[]> = {};
		if (!isService && user) {
			const storage = new StorageRepository(supabase);
			const uploadedById = new Map<string, string>();
			for (const item of cart) {
				for (const a of item.attachments ?? []) {
					let path = uploadedById.get(a.id);
					if (!path) {
						const uploaded = await storage.uploadAttachment(a.uri, user.id, a.id);
						if (!uploaded.url) throw new Error(`No se pudo adjuntar ${a.name}: ${uploaded.error ?? "inténtalo de nuevo."}`);
						uploadedById.set(a.id, (path = uploaded.url));
					}
					(attachmentPaths[item.lineId] ??= []).push(path);
				}
			}
		}
		return fulfillment === "service"
			? bookService({ business, cart, at: at!, place: servicePlace, address: addressValue, location: currentAddress?.location, notes, requestId: requestId.current, useReward })
			: createOrder({ business, cart, fulfillment: fulfillment!, address: addressValue, addressId: currentAddress?.id ?? null, location: currentAddress?.location ?? null, notes, driverNotes, requestId: requestId.current, scheduledFor: scheduled ? when : null, attachmentPaths, paymentMethod, useReward });
	};

	const openOrder = async (orderId: string) => {
		// Ya está creado: el loader termina su vuelta antes de salir de la pantalla (si no, se cortaría la animación).
		await finishLoaderCycle();
		navigation.popToTop();
		showOrder(orderId);
	};

	// A domicilio abre el seguimiento; lo demás, el detalle.
	const showOrder = (orderId: string) => {
		const created = useOrderStore.getState().orders.find((o) => o.id === orderId);
		navigation.navigate(created && isTrackable(created) ? "Tracking" : "OrderDetail", { orderId });
	};

	/** Muestra por qué no se pudo crear. */
	const orderFailed = (err: any) => {
		// Un rechazo de la base es definitivo: el siguiente intento es una solicitud nueva (quizá con otros datos).
		if (!isNetworkError(err) && !(err instanceof PriceChangedError)) requestId.current = newRequestId();
		// El negocio cambió precios justo antes de confirmar: se actualiza el carrito y se pide revisar.
		if (err instanceof PriceChangedError) {
			setPaying(false);
			updateCartPrices(err.prices);
			showDialog({
				title: "Cambiaron los precios",
				message: "El negocio actualizó algunos precios mientras confirmabas. Revisa el detalle de tu pedido con los nuevos precios y, si estás de acuerdo, vuelve a confirmar.",
				intent: "warning",
				confirmText: "Revisar pedido",
			});
		}
		// No se da por enviado lo de ahora: se muestra el que sí llegó.
		if (err instanceof PreviousOrderError) {
			setPaying(false);
			navigation.popToTop();
			// El carrito se queda: si cancela ese pedido, envía el de ahora sin armarlo otra vez.
			showOrder(err.orderId);
			showDialog(PREVIOUS_ORDER_DIALOG);
		}
	};

	/** Sin envío a la zona: se explica y, si falta la tarifa de Coco, la base avisa al administrador. */
	const warnUnavailableZone = async () => {
		const { data: reported, error } = await supabase.rpc("report_unpriced_zone", { p_business: business.id, p_address_id: addressId! });
		if (error) console.error("No se pudo avisar de la zona sin tarifa:", error);
		showDialog({
			title: "Aún no llegamos a tu zona",
			message: reported
				? "Todavía no tenemos precio de envío para tu dirección. Ya avisamos a Coco para que lo revise; mientras tanto puedes usar otra dirección."
				: "Este negocio no tiene envío a tu dirección. Puedes usar otra dirección o elegir otro negocio.",
			intent: "info",
		});
	};

	/** true: falta que declare su edad; el pedido sigue cuando la confirma. */
	const askAge = async () => {
		const { data, error } = await supabase.rpc("alcohol_confirmation_needed", { p_products: cart.map((i) => i.productId) });
		if (error) throw error;
		if (!data) return false;
		showDialog({
			title: "¿Eres mayor de 18 años?",
			message: "Tu pedido lleva alcohol. Al continuar declaras que eres mayor de edad; al recibirlo te pedirán una identificación.",
			type: "options",
			confirmText: "Sí, soy mayor",
			cancelText: "No",
			onConfirm: async () => {
				const { error: confirmError } = await supabase.rpc("confirm_adult");
				if (confirmError) return form.notice.show("error", "No se pudo guardar tu confirmación. Inténtalo de nuevo.");
				void submit();
			},
		});
		return true;
	};

	const submit = async () => {
		if (blocker) {
			form.notice.show(blocker.startsWith("Calculando") ? "info" : "error", blocker);
			return;
		}
		if (quoted && quote?.unavailable) {
			void warnUnavailableZone();
			return;
		}
		if (!validate() || !fulfillment) return;
		Keyboard.dismiss();
		try {
			// Sin autorización de alcohol (todos, hoy) no se consulta nada.
			if (!isService && business?.alcoholAllowed && (await askAge())) return;
		} catch {
			form.notice.show("error", "No se pudo revisar tu pedido. Revisa tu conexión e inténtalo de nuevo.");
			return;
		}
		if (paymentMethod === "card") {
			setPaying(true);
			return;
		}
		setSubmitting(true);
		try {
			await openOrder(await placeOrder());
		} catch (err: any) {
			orderFailed(err);
			if (!(err instanceof PriceChangedError) && !(err instanceof PreviousOrderError)) form.notice.show("error", err?.message ?? "No se pudo crear el pedido. Inténtalo de nuevo.");
		} finally {
			setSubmitting(false);
		}
	};

	const payForm = async (saved: Card | null) => {
		try {
			cardOrder.current ??= { id: await placeOrder(), paid: false };
		} catch (err) {
			orderFailed(err);
			throw err;
		}
		return cardPayment.cardForm(cardOrder.current.id, saved);
	};

	const payCharge = async (card: unknown) => {
		const order = cardOrder.current!;
		const status = await cardPayment.charge(order.id, card);
		if (status === "refunding") {
			return { title: "Pago devuelto", message: "El pedido ya no estaba disponible. Te devolvemos el cargo a tu tarjeta." };
		}
		order.paid = true;
		return status === "approved"
			? { title: "Pago recibido", message: "Tu pedido ya llegó al negocio.", intent: "success" as const }
			: { title: "Pago en revisión", message: "No vuelvas a pagar: tu pedido se actualiza solo." };
	};

	// Al cerrar la hoja: pagado abre el pedido; sin pagar, se descarta y el carrito queda como estaba.
	const closePay = async () => {
		setPaying(false);
		const order = cardOrder.current;
		if (!order) return;
		cardOrder.current = null;
		requestId.current = newRequestId();
		if (!order.paid) {
			setDiscarding(true);
			try {
				// El cargo pudo pasar aunque la app no viera la respuesta: se pregunta antes de descartar.
				await reload(order.id);
				order.paid = !!useOrderStore.getState().orders.find((o) => o.id === order.id)?.cardPaidAt;
				if (!order.paid) await cancelOrder(order.id, "No se completó el pago");
			} catch (err) {
				// Sin red no se pudo descartar: queda «Falta tu pago» en Pedidos y vence solo en 15 minutos.
				console.error("No se pudo descartar el pedido sin pagar:", err);
			} finally {
				setDiscarding(false);
			}
		}
		if (order.paid) {
			// Se sale antes de vaciar el carrito: vacío, esta pantalla desmonta la hoja.
			navigation.popToTop();
			showOrder(order.id);
			clearCart("product");
		}
	};

	const summary = (
		<View ref={form.field("file")} collapsable={false}>
			<Block title={wide ? undefined : "Resumen"} card={!wide} error={missingFile ? errorOf("file") : undefined}>
				{cart.map((i) => (
					<View key={i.lineId} style={styles.sumRow}>
						<Text style={{ flex: 1, color: colors.textPrimaryLight }}>
							{lineText(i.quantity, i.productName, measuredLine(i.productName, i.quantity, i.sale?.unit))}
							{i.modifiers.length > 0 ? ` (${i.modifiers.map((m) => m.name).join(", ")})` : ""}
						</Text>
						<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(cartItemUnitPrice(i) * i.quantity)}</Text>
					</View>
				))}
				<View style={[styles.sep, { backgroundColor: colors.borderLight }]} />
				<View style={styles.sumRow}>
					<Text style={{ color: colors.textSecondaryLight }}>Subtotal</Text>
					<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(subtotal)}</Text>
				</View>
				{discount > 0 && (
					<View style={styles.sumRow}>
						<Text style={{ color: colors.success }}>Premio de sellos</Text>
						<Text style={{ color: colors.success, fontWeight: FontWeight.bold }}>−{formatMoney(discount)}</Text>
					</View>
				)}
				{fulfillment === "delivery" && (
					<View style={styles.sumRow}>
						<Text style={{ color: colors.textSecondaryLight }}>Envío</Text>
						{quoteFailed ? (
							<Text accessibilityRole="button" onPress={() => setQuoteAttempt((n) => n + 1)} style={{ color: colors.clientBg, fontWeight: FontWeight.bold }}>
								Reintentar
							</Text>
						) : (
							<Text style={{ color: colors.textPrimaryLight }}>
								{!quote ? "Calculando…" : quote.unavailable ? "No disponible" : quote.freeShipping ? "Gratis" : formatMoney(deliveryCost)}
							</Text>
						)}
					</View>
				)}
				<View style={styles.sumRow}>
					<Text style={[styles.total, { color: colors.textPrimaryLight }]}>Total{estimate ? " aproximado" : ""}</Text>
					<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(total)}</Text>
				</View>
				{preorderDeposit > 0 && (
					<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
						Este encargo pide un anticipo de {formatMoney(preorderDeposit)} por transferencia (tienes{" "}
						{business.depositHoldMinutes} min para pagarlo o se cancela). Al recibir pagas el resto.
					</Text>
				)}
				{fulfillment === "service" && depositDue > 0 && (
					<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
						Esta cita requiere un apartado de {formatMoney(depositDue)} por transferencia. Tendrás{" "}
						{business.depositHoldMinutes} min para pagarlo o el horario se libera.
					</Text>
				)}
				{fulfillment === "service" && !asksDeposit && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Este negocio no pide apartado. Si no puedes asistir, cancela con tiempo: las inasistencias sin aviso pueden provocar una advertencia o la suspensión de tu cuenta.
					</Text>
				)}
			</Block>
		</View>
	);

	return (
		<View style={styles.flex}>
		<SoftKeyboardAvoidingView style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<PageColumn max={PAGE.split}>
			<ScreenHeader title="Confirmar pedido" onBack={() => navigation.goBack()} />
			<Split>
			<FormScrollView ref={form.scrollRef} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg }} keyboardShouldPersistTaps="handled">
				<Block>
					<CartBusinessCard business={business} isService={isService} />
				</Block>

				{!hasPhone && (
					<View ref={form.field("phone")} collapsable={false}>
						<Block title="Tu teléfono" error={errorOf("phone")}>
							<Text accessibilityRole="button" onPress={() => navigation.navigate("UserSetup")} style={{ color: colors.clientBg, fontWeight: FontWeight.bold }}>
								Agregar teléfono
							</Text>
						</Block>
					</View>
				)}

				{options.length > 1 && (
					<Block title="¿Cómo lo quieres?">
						<SegmentedChoice
							value={fulfillment!}
							options={options.map((m) => ({ value: m, label: FULFILLMENT_LABELS[m] }))}
							onChange={setChosen}
						/>
					</Block>
				)}

				{fulfillment === "service" && (
					<View ref={form.field("at")} collapsable={false}>
						<Block title="Tu cita" error={errorOf("at")}>
							{business.servicePlaces.length > 1 && (
								<SegmentedChoice
									value={servicePlace!}
									options={business.servicePlaces.map((p) => ({ value: p, label: SERVICE_PLACE_LABELS[p] }))}
									onChange={setPlace}
								/>
							)}
							<SelectField
								value={at ? formatAppointment(at, business.timezone) : null}
								placeholder="Elegir fecha y hora"
								left={<Ionicons name="calendar-outline" size={20} color={colors.clientBg} />}
								onPress={() => setPickerOpen(true)}
							/>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Duración estimada: {duration} min
							</Text>
						</Block>
					</View>
				)}

				{scheduled && (
					<View ref={form.field("when")} collapsable={false}>
						<Block title="Tu encargo" error={errorOf("when")}>
							<SelectField
								value={when ? formatAppointment(when, business.timezone) : null}
								placeholder="Elegir fecha y hora"
								left={<Ionicons name="calendar-outline" size={20} color={colors.clientBg} />}
								onPress={() => setScheduleOpen(true)}
							/>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Se pide con {leadHours} h de anticipación como mínimo.
							</Text>
							{mixedPreorderNote(cart) && (
								<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>{mixedPreorderNote(cart)}</Text>
							)}
						</Block>
					</View>
				)}


				{needsAddress && (
					<View ref={form.field("address")} collapsable={false}>
						<Block title={fulfillment === "service" ? "Dirección de la cita" : "Entregar en"} error={errorOf("address")}>
							<SelectField
								left={<Ionicons name="location-outline" size={20} color={colors.clientBg} />}
								onPress={() => setAddressOpen(true)}
							>
								<View style={{ flex: 1 }}>
									{currentAddress ? (
										<>
											<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{currentAddress.name}</Text>
											<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={2}>
												{currentAddress.address}
											</Text>
										</>
									) : (
										<Text style={{ color: colors.textSecondaryLight }}>Elegir dirección</Text>
									)}
								</View>
							</SelectField>
						</Block>
					</View>
				)}
				{fulfillment === "pickup" && (
					<Block title="Recoges en" card>
						<Text style={{ color: colors.textPrimaryLight }}>{business.address}</Text>
						<View style={styles.routeRow}>
							<Text style={{ flex: 1, color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Listo en ~{business.prepTimeMinutes} min
							</Text>
							<TouchableOpacity
								style={styles.routeBtn}
								onPress={() => setRouteTo({ location: business.location, text: business.address })}
								activeOpacity={0.6}
								accessibilityRole="button"
							>
								<Ionicons name="navigate" size={14} color={colors.clientBg} />
								<Text style={{ color: colors.clientBg, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>Cómo llegar</Text>
							</TouchableOpacity>
						</View>
					</Block>
				)}

				<View style={wide && styles.pair}>
				<View style={wide && styles.half}>
				<Block title="Notas para el negocio">
					<NoteButton title="Notas para el negocio" placeholder="Agregar nota para el negocio" value={notes} onChange={setNotes} maxLength={300} />
				</Block>
				</View>
				<View style={wide && styles.half}>
				{fulfillment === "delivery" && (
					<Block title="Notas para el repartidor">
						<NoteButton
							title="Notas para el repartidor"
							placeholder="Ej. casa azul, toca el timbre"
							value={driverNotes}
							onChange={setDriverNotes}
							maxLength={300}
							hint="Lo verá el repartidor cuando acepte tu pedido."
						/>
					</Block>
				)}
				</View>
				</View>

				{reward && (
					<Block card>
						<ToggleField
							label={`Usar mi premio: ${reward.label}`}
							value={useReward}
							onValueChange={setWantsReward}
							disabled={rewardMissing || submitting}
							activeDescription="Juntaste tus sellos en este negocio."
							inactiveDescription={rewardMissing ? "Agrega ese producto a tu pedido para usarlo." : "Puedes guardarlo para otro pedido."}
						/>
					</Block>
				)}

				<Block title="Forma de pago">
					<PaymentMethod
						type={isService ? "service" : "order"}
						acceptsCard={business.acceptsCard}
						value={paymentMethod}
						onChange={setMethodChoice}
						hint={
							fulfillment === "delivery"
								? "Pagas en efectivo al repartidor al recibir tu pedido."
								: fulfillment === "pickup"
									? `${CASH_PAYMENT_NOTES.pickup}.`
									: "El negocio fija el monto final al terminar el servicio."
						}
					/>
				</Block>

				{!wide && summary}
			</FormScrollView>

			<Dock notice={form.notice} title="Resumen" style={[styles.footer, { borderColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }]}>
				{wide && summary}
				<PrimaryButton title={fulfillment === "service" ? "Solicitar cita" : paymentMethod === "card" ? "Pagar y hacer pedido" : "Hacer pedido"} loading={submitting || discarding} onPress={submit} />
			</Dock>
			</Split>
			</PageColumn>

			<PaySheet
				visible={paying}
				onClose={closePay}
				balance={total}
				dueAmount={null}
				onCardForm={payForm}
				onCharge={payCharge}
			/>
			<MapPickerSheet
				target={routeTo}
				onClose={() => setRouteTo(null)}
				onOpen={(url) =>
					Linking.openURL(url).catch(() =>
						showDialog({ title: "No se pudo abrir el mapa", message: "Verifica que tengas una app de mapas.", intent: "error" }),
					)
				}
			/>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
			<SchedulePicker
				visible={scheduleOpen}
				openingHours={business.openingHours}
				timezone={business.timezone}
				leadHours={leadHours}
				onClose={() => setScheduleOpen(false)}
				onPick={(date) => {
					setWhen(date);
					setScheduleOpen(false);
				}}
			/>
			<ServiceSlotPicker
				visible={pickerOpen}
				businessId={business.id}
				timezone={business.timezone}
				durationMinutes={duration}
				onClose={() => setPickerOpen(false)}
				onPick={(date) => {
					setAt(date);
					setPickerOpen(false);
				}}
			/>
		</SoftKeyboardAvoidingView>
		{loader}
		</View>
	);
};

/** Sección de la pantalla; con `card`, el contenido va en una tarjeta (misma línea gráfica que las de negocio). */
const Block = ({ title, card, error, children }: { title?: string; card?: boolean; error?: string | null; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View>
			<View style={styles.block}>
				{!!title && <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.bold }}>{title}</Text>}
				<View
					style={[
						styles.block,
						card && [styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }],
					]}
				>
					{children}
				</View>
			</View>
			{/* Su renglón está reservado aunque no haya error: es la separación entre secciones. */}
			<FieldError flush message={error} />
		</View>
	);
};

const styles = StyleSheet.create({
	block: { gap: Spacing.sm },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
	routeRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	pair: { flexDirection: "row", gap: Spacing.md },
	half: { flex: 1 },
	routeBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
	flex: { flex: 1 },
	container: { flex: 1 },
	center: { flex: 1, alignItems: "center", justifyContent: "center" },
	sumRow: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
	sep: { height: StyleSheet.hairlineWidth },
	total: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm, borderTopWidth: 1 },
});
