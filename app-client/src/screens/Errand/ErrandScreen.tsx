import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { Chip } from "@coco/shared/components/Chip";
import { SingleSelectField } from "@coco/shared/components/SingleSelectField";
import { Stepper } from "@coco/shared/components/Stepper";
import { SelectField } from "@coco/shared/components/SelectField";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	Keyboard,
	ActivityIndicator,
	Image,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { ErrandPayment, ErrandType } from "@coco/shared/core/entities";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import * as ImagePicker from "expo-image-picker";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useSupabaseContext } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { ColumnBreak, FormColumns } from "@coco/shared/components/FormColumns";
import { SAVE_BUTTON_MAX_WIDTH } from "@coco/shared/components/FloatingSaveButton";
import { CocoLoader, finishLoaderCycle } from "@coco/shared/components/CocoLoader";
import { isNetworkError } from "@coco/shared/utils/friendlyError";
import { isValidGeo } from "@coco/shared/utils/maps";
import { useAddressMap } from "@coco/shared/hooks/useAddressMap";
import { newRequestId } from "@coco/shared/utils/uuid";
import { emptyAddress, formatAddress, zoneKeyOf } from "@coco/shared/utils/address";
import { PaymentMethod } from "@/components/PaymentMethod";
import { AddressSheet } from "@/components/AddressSheet";
import { PickupSheet, type PickupPlace } from "@/components/PickupSheet";
import { useClientActions } from "@/hooks/clientOrders";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { ERRAND_PAYMENT_LABELS } from "@/utils/errandUi";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { formatMoney } from "@/utils/orderUi";

const FEE_STEP = 5;

export const ErrandScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { createErrand } = useClientActions();
	const { vehicleTypes } = useCatalogs();
	const settings = usePlatformSettings("errand_");
	const waitSettings = usePlatformSettings("wait_");
	const user = useAppStore((s) => s.user);
	const address = useAddressStore(selectCurrentAddress);
	const PinField = useAddressMap();

	const pay = usePlatformSettings("pay_");
	const [methodChoice, setMethodChoice] = useState<"cash" | "card">("cash");
	const paymentMethod =
		pay?.pay_errand_card === 1 && (methodChoice === "card" || pay.pay_errand_cash === 0) ? "card" : "cash";
	const [type, setType] = useState<ErrandType>((useRoute<any>().params?.type as ErrandType) ?? "simple");
	const [description, setDescription] = useState("");
	const [pickup, setPickup] = useState<PickupPlace | null>(null);
	// Lugar que se está editando: 0 = el primero, 1… = los extra.
	const [editing, setEditing] = useState<number | null>(null);
	const [extraPlaces, setExtraPlaces] = useState<PickupPlace[]>([]);
	const { types } = useErrandTypes();
	const pickupKey = pickup && zoneKeyOf(pickup.parts);
	const pickupText = pickup ? formatAddress(pickup.parts) : "";
	const [advanceText, setAdvanceText] = useState("");
	const [payment, setPayment] = useState<ErrandPayment>("driver_advances");
	const [feeDelta, setFeeDelta] = useState(0);
	const [vehicle, setVehicle] = useState<string | null>(null);
	const [addressOpen, setAddressOpen] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [waitChoice, setWaitMax] = useState(0);
	const [cargo, setCargo] = useState("");
	const [pieces, setPieces] = useState("1");
	const [floors, setFloors] = useState("");
	const [helper, setHelper] = useState(false);
	const [photos, setPhotos] = useState<string[]>([]);
	const supabase = useSupabaseContext();
	const requestId = useRef(newRequestId());
	const keys = useFormKeys();
	const form = useFormErrors();

	// Todos los hooks van antes del «return» de carga: con menos hooks en el primer render React falla al llegar
	// los datos y la app se cierra.
	// Si la consulta falla no se frena el pedido.
	const driverOnline = useCallback(
		async (from: string, to: string | null) => {
			// Sin municipio en la dirección, create_errand da su propio error.
			if (!to) return true;
			const { data, error } = await supabase.rpc("errand_driver_online", { p_pickup: from, p_delivery: to });
			return !!error || data !== false;
		},
		[supabase],
	);

	// El aviso se quita cuando se conecta alguno, o al cambiar de lugar.
	const [noDriverRoute, setNoDriverRoute] = useState<string | null>(null);
	const route = `${pickupKey}>${address?.municipalityKey}`;
	const hideNotice = form.notice.hide;
	useEffect(() => {
		if (!noDriverRoute) return;
		const clear = () => {
			setNoDriverRoute(null);
			hideNotice();
		};
		if (route !== noDriverRoute) return clear();
		const [from, to] = noDriverRoute.split(">");
		const timer = setInterval(() => driverOnline(from, to).then((ok) => ok && clear()), 15000);
		return () => clearInterval(timer);
	}, [noDriverRoute, route, driverOnline, hideNotice]);

	const info = types?.find((t) => t.id === type);

	if (!settings || !info) {
		return (
			<View style={[styles.center, { backgroundColor: colors.backgroundLight }]}>
				<ActivityIndicator color={colors.clientBg} />
			</View>
		);
	}

	const waitIncluded = waitSettings?.wait_included_minutes ?? 20;
	const waitCap = waitSettings?.wait_max_minutes ?? 60;
	const waitOptions = [...new Set([waitIncluded, 30, 40, waitCap])]
		.filter((m) => m >= waitIncluded && m <= waitCap)
		.sort((a, b) => a - b);
	const waitMax = waitOptions.includes(waitChoice) ? waitChoice : waitIncluded;

	const places = info.route === "multi" ? extraPlaces.slice(0, info.maxStops - 1) : [];
	const fromMe = info.route === "from_me";
	const roundTrip = info.route === "round_trip";
	const minFee = info.minFee + info.extraStopFee * places.length;
	const maxAdvance = settings.errand_max_advance ?? 0;
	const fee = minFee + feeDelta;
	const advance = Number(advanceText.replace(",", ".")) || 0;
	const freightVehicles = vehicleTypes.filter((v) => v.allowsFreight);
	const minVehicle = type === "freight" ? (vehicle ?? freightVehicles[0]?.id) : undefined;
	const hasPhone = (user?.phone ?? "").replace(/\D/g, "").length >= 10;

	const freight = type === "freight";
	const addressMissing =
		(!address && "Elige o agrega tu dirección de entrega") ||
		// Con mapa la parada del cliente necesita su pin; las direcciones viejas pueden no tenerlo.
		(!!PinField && !!address && !isValidGeo(address.location) && "Tu dirección no tiene pin. Edítala y márcalo en el mapa");
	const addressFirst = fromMe || roundTrip;
	// En el orden de la pantalla: al enviar se sube al primero que falte.
	const { errorOf, validate } = form.check({
		phone: !hasPhone && "Agrega tu teléfono",
		description: description.trim().length < 3 && "Describe lo que necesitas (3 letras o más)",
		...(addressFirst && { address: addressMissing }),
		pickup: !pickupKey ? "Indica dónde se hace el mandado" : places.some((p) => !zoneKeyOf(p.parts)) && "Completa la dirección de cada lugar",
		...(!addressFirst && { address: addressMissing }),
		vehicle: freight && !minVehicle && "Elige el vehículo para el flete",
		cargo: freight && cargo.trim().length < 3 && "Di qué hay que cargar",
		pieces: freight && !(Number(pieces) >= 1 && Number(pieces) <= 100) && "De 1 a 100 piezas",
		floors: freight && Number(floors) > 20 && "Máximo 20 pisos",
		photos: freight && photos.length === 0 && "Agrega al menos una foto de la carga",
		advance: (advance < 0 || advance > maxAdvance) && `Máximo ${formatMoney(maxAdvance)}`,
	});

	const addPhoto = async () => {
		const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
		if (!picked.canceled) setPhotos((all) => [...all, picked.assets[0].uri].slice(0, 3));
	};

	const submit = async () => {
		if (!validate() || !address || !pickup || !pickupKey) return;
		Keyboard.dismiss();
		setSubmitting(true);
		try {
			// Sin repartidor en línea para esta ruta no se crea: se cancelaría solo.
			if (!(await driverOnline(pickupKey, address.municipalityKey))) {
				setNoDriverRoute(`${pickupKey}>${address.municipalityKey}`);
				form.notice.pin("warning", "No hay repartidores cerca por ahora");
				return;
			}
			let freightPhotos: string[] | undefined;
			if (type === "freight") {
				if (!user) throw new Error("Vuelve a iniciar sesión.");
				const storage = new StorageRepository(supabase);
				const uploads = await Promise.all(
					photos.map((uri, i) =>
						storage.uploadPrivateImage(uri, "customers", user.id, ["freight", requestId.current], `carga-${i}`),
					),
				);
				const failed = uploads.find((u) => !u.url);
				if (failed) throw new Error(failed.error ?? "No se pudieron subir las fotos.");
				freightPhotos = uploads.map((u) => u.url!);
			}
			const orderId = await createErrand({
				type,
				description,
				pickupAddress: `${pickup.name}, ${pickupText}`,
				pickupMunicipality: pickupKey,
				pickupLocation: pickup.location,
				deliveryLocation: address.location,
				deliveryAddress: address.address,
				deliveryAddressId: address.id,
				payment: advance > 0 ? payment : "driver_advances",
				advance,
				fee,
				minVehicle,
				requestId: requestId.current,
				waitMax: info.allowsWait ? waitMax : undefined,
				places: places.map((p) => ({ address: `${p.name}, ${formatAddress(p.parts)}`, municipality: zoneKeyOf(p.parts)!, location: p.location ?? undefined })),
				freight:
					type === "freight"
						? { items: cargo.trim(), count: Number(pieces), floors: Number(floors) || 0, helper }
						: undefined,
				freightPhotos,
				card: paymentMethod === "card",
			});
			// Ya está creado: el loader termina su vuelta antes de salir de la pantalla (si no, se cortaría la animación).
			await finishLoaderCycle();
			navigation.popToTop();
			navigation.navigate("OrderDetail", { orderId });
		} catch (err: any) {
			if (!isNetworkError(err)) requestId.current = newRequestId();
			form.notice.show("error", err?.message ?? "No se pudo crear el mandado. Inténtalo de nuevo.");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Pedir un mandado" onBack={() => navigation.goBack()} />
			<ScrollView ref={form.scrollRef} contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} keyboardShouldPersistTaps="handled">
				{/* En tablet ancha: el mandado a la izquierda; el dinero y el resumen a la derecha. */}
				<FormColumns gap={Spacing.lg}>
				{!hasPhone && (
					<View ref={form.field("phone")} collapsable={false}>
						<Block title="Tu teléfono">
							<Text accessibilityRole="button" onPress={() => navigation.navigate("UserSetup")} style={{ color: colors.clientBg, fontWeight: FontWeight.bold }}>
								Agregar teléfono
							</Text>
							<FieldError flush message={errorOf("phone")} />
						</Block>
					</View>
				)}

				<Block title="¿Qué necesitas?">
					<SingleSelectField
						title="¿Qué necesitas?"
						options={types!.filter((t) => t.active).map((t) => ({ value: t.id, label: t.label }))}
						value={type}
						onChange={(id) => {
							setType(id as ErrandType);
							setFeeDelta(0);
						}}
					/>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{info.description}
					</Text>
				</Block>

				<View ref={form.field("description")} collapsable={false}>
				<Block title="Describe el mandado">
					<InputField
						label="Describe el mandado"
						showLabel={false}
						accessibilityLabel="Describe el mandado"
						containerStyle={styles.flush}
						value={description}
						onChangeText={setDescription}
						placeholder="Ej. Comprar 2 kg de tortillas y una caja de paracetamol"
						multiline
						maxLength={500}
						error={errorOf("description")}
					/>
				</Block>
				</View>

				{(fromMe || roundTrip) && (
					<View ref={form.field("address")} collapsable={false}>
						<Block title={roundTrip ? "Pasa contigo y regresa a" : "Se recoge en"}>
							<PlaceCard name={address?.name} detail={address?.address} empty="Elegir dirección" onPress={() => setAddressOpen(true)} />
							<FieldError flush message={errorOf("address")} />
						</Block>
					</View>
				)}

				<View ref={form.field("pickup")} collapsable={false}>
					<Block title={fromMe ? "Se entrega en" : type === "document" ? "Se recoge en" : "Se hace en"}>
						<PlaceCard name={pickup?.name} detail={pickupText} empty="Agregar lugar" onPress={() => setEditing(0)} />
						{places.map((place, i) => (
							<View key={i} style={{ gap: Spacing.xs }}>
								<PlaceCard name={place.name} detail={formatAddress(place.parts)} empty="Agregar lugar" onPress={() => setEditing(i + 1)} />
								<TouchableOpacity onPress={() => setExtraPlaces((all) => all.filter((_, j) => j !== i))} hitSlop={8}>
									<Text style={{ color: colors.error, fontSize: FontSize.sm, textAlign: "right" }}>Quitar lugar {i + 2}</Text>
								</TouchableOpacity>
							</View>
						))}
						{info.route === "multi" && pickup && places.length < info.maxStops - 1 && (
							<TouchableOpacity style={[styles.option, { borderColor: colors.borderLight }]} onPress={() => setEditing(places.length + 1)}>
								<Ionicons name="add-circle-outline" size={20} color={colors.clientBg} />
								<Text style={{ flex: 1, color: colors.textPrimaryLight }}>Agregar otra parada</Text>
								{info.extraStopFee > 0 && (
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>+{formatMoney(info.extraStopFee)}</Text>
								)}
							</TouchableOpacity>
						)}
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							{fromMe
								? "El repartidor pasa contigo por el envío y la tarifa se le paga en ese momento."
								: "Solo lo verán repartidores que trabajan en esta zona y en la de entrega."}
						</Text>
						<FieldError flush message={errorOf("pickup")} />
					</Block>
				</View>

				{!fromMe && !roundTrip && (
					<View ref={form.field("address")} collapsable={false}>
						<Block title="Se entrega en">
							<PlaceCard name={address?.name} detail={address?.address} empty="Elegir dirección" onPress={() => setAddressOpen(true)} />
							<FieldError flush message={errorOf("address")} />
						</Block>
					</View>
				)}

				{type === "freight" && freightVehicles.length > 0 && (
					<Block title="Vehículo mínimo">
						<View ref={form.field("vehicle")} collapsable={false} style={styles.wrap}>
							{freightVehicles.map((v) => (
								<Chip key={v.id} label={v.label} active={v.id === minVehicle} onPress={() => setVehicle(v.id)} />
							))}
						</View>
						<FieldError flush message={errorOf("vehicle")} />
					</Block>
				)}

				{info.allowsWait && (
					<Block title="¿Cuánto puede esperar?">
						<View style={styles.wrap}>
							{waitOptions.map((m) => (
								<Chip key={m} label={`${m} min`} active={m === waitMax} onPress={() => setWaitMax(m)} />
							))}
						</View>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							{waitIncluded} min incluidos; cada 10 min extra cuesta {formatMoney(waitSettings?.wait_block_price ?? 10)}. Nunca se cobra más de lo que elijas sin tu permiso.
						</Text>
					</Block>
				)}

				{type === "freight" && (
					<Block title="La carga">
						<View ref={form.field("cargo")} collapsable={false}>
							<InputField label="Qué es" containerStyle={styles.flush} value={cargo} onChangeText={setCargo} placeholder="Ej. refrigerador y una cama" maxLength={300} {...keys.next(1)} error={errorOf("cargo")} />
						</View>
						<View ref={form.field("pieces")} collapsable={false}>
							<InputField
							label="Cuántas piezas" containerStyle={styles.flush}
							value={pieces}
							onChangeText={(v) => setPieces(v.replace(/\D/g, ""))}
							keyboardType="number-pad"
							maxLength={3}
							showLabel
							{...keys.next(2)} error={errorOf("pieces")} />
						</View>
						<View ref={form.field("floors")} collapsable={false}>
							<InputField
							label="Pisos por escaleras" containerStyle={styles.flush}
							value={floors}
							onChangeText={(v) => setFloors(v.replace(/\D/g, ""))}
							keyboardType="number-pad"
							placeholder="0"
							maxLength={2}
							showLabel
							{...keys.next(3)} error={errorOf("floors")} />
						</View>
						<View style={styles.sumRow}>
							<Text style={{ color: colors.textPrimaryLight }}>Necesito ayuda para cargar</Text>
							<AppSwitch value={helper} onValueChange={setHelper} />
						</View>
						<View ref={form.field("photos")} collapsable={false}>
							<PrimaryButton title={`Agregar foto (${photos.length}/3)`} disabled={photos.length >= 3} onPress={addPhoto} />
							<FieldError flush message={errorOf("photos")} />
						</View>
						{photos.length > 0 && (
							<View style={styles.wrap}>
								{photos.map((uri) => (
									<TouchableOpacity key={uri} onPress={() => setPhotos((all) => all.filter((p) => p !== uri))}>
										<Image source={{ uri }} style={styles.photo} />
										<Text style={{ color: colors.error, fontSize: FontSize.sm, textAlign: "center" }}>Quitar</Text>
									</TouchableOpacity>
								))}
							</View>
						)}
					</Block>
				)}

				<ColumnBreak />

				<Block title="Dinero del mandado (opcional)">
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Si hay que pagar algo (compras, trámites), indica cuánto. Máximo {formatMoney(maxAdvance)}.
					</Text>
					<View ref={form.field("advance")}>
						<InputField
							value={advanceText}
							onChangeText={setAdvanceText}
							keyboardType="decimal-pad"
							placeholder="0"
							{...keys.last(4)}
							flush
							height={54}
							money
							style={{ fontSize: FontSize.lg }}
						/>
					</View>
					<FieldError flush message={errorOf("advance")} />
					{advance > 0 &&
						(Object.keys(ERRAND_PAYMENT_LABELS) as ErrandPayment[]).map((p) => {
							const on = p === payment;
							return (
								<OptionRow
									key={p}
									type="radio"
									label={ERRAND_PAYMENT_LABELS[p].title}
									hint={ERRAND_PAYMENT_LABELS[p].hint}
									selected={on}
									onPress={() => setPayment(p)}
								/>
							);
						})}
				</Block>

				<Block title="Verificación de PIN">
					<View style={[styles.option, { borderColor: colors.borderLight, opacity: 0.55 }]}>
						<Ionicons name="lock-closed-outline" size={22} color={colors.textSecondaryLight} />
						<View style={{ flex: 1 }}>
							<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
								PIN para quien recibe (próximamente)
							</Text>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Por ahora el mandado se entrega sin PIN. Pronto quien recibe podrá validarlo con el repartidor.
							</Text>
						</View>
						<AppSwitch value={false} disabled />
					</View>
				</Block>

				<Block title="Tarifa para el repartidor">
					<Stepper
						value={formatMoney(fee)}
						onMinus={() => setFeeDelta((d) => Math.max(0, d - FEE_STEP))}
						onPlus={() => setFeeDelta((d) => d + FEE_STEP)}
						minusDisabled={feeDelta === 0}
						minusLabel="Bajar la tarifa"
						plusLabel="Subir la tarifa"
						style={styles.feeRow}
					/>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm, textAlign: "center" }}>
						Mínimo {formatMoney(minFee)}. Una tarifa más alta se toma más rápido; el repartidor puede proponerte otra.
					</Text>
				</Block>

				<Block title="Forma de pago">
					<PaymentMethod
						type="errand"
						hint="Le pagas en efectivo al repartidor."
						cardHint="Pagas la tarifa cuando un repartidor lo tome; el dinero de las compras va en efectivo."
						value={paymentMethod}
						onChange={setMethodChoice}
					/>
				</Block>

				<Block title="Resumen">
					<View style={styles.sumRow}>
						<Text style={{ color: colors.textSecondaryLight }}>Tarifa</Text>
						<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(fee)}</Text>
					</View>
					{advance > 0 && (
						<View style={styles.sumRow}>
							<Text style={{ color: colors.textSecondaryLight }}>Dinero del mandado</Text>
							<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(advance)}</Text>
						</View>
					)}
					<View style={styles.sumRow}>
						<Text style={[styles.total, { color: colors.textPrimaryLight }]}>Total</Text>
						<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(fee + advance)}</Text>
					</View>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Si nadie lo toma en {settings.errand_open_minutes ?? 30} min, el mandado se cancela solo.
					</Text>
				</Block>
				</FormColumns>
			</ScrollView>

			<StickyFooter notice={form.notice} style={[styles.footer, { borderColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }]}>
				<PrimaryButton title="Pedir mandado" style={styles.submit} loading={submitting} onPress={submit} />
			</StickyFooter>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
			<PickupSheet
				visible={editing !== null}
				pinnable
				title={fromMe ? "¿Dónde se entrega?" : type === "document" ? "¿Dónde se recoge?" : "¿Dónde se hace?"}
				// La primera vez solo se copia la zona de la dirección predeterminada: calle, números y referencias son de esa casa.
				initial={
					(editing ? extraPlaces[editing - 1] : pickup) ??
					{ name: "", parts: address ? { ...address.parts, street: "", extNumber: "", intNumber: "", notes: "" } : emptyAddress() }
				}
				onClose={() => setEditing(null)}
				onAccept={(place) => {
					if (!editing) return setPickup(place);
					setExtraPlaces((all) => {
						const next = [...all];
						next[editing - 1] = place;
						return next;
					});
				}}
			/>
			<CocoLoader overlay visible={submitting} color={colors.clientBg} label="Publicando tu mandado…" />
		</SoftKeyboardAvoidingView>
	);
};

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={{ gap: Spacing.sm }}>
			<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.bold }}>{title}</Text>
			{children}
		</View>
	);
};

const PlaceCard = ({ name, detail, empty, onPress }: { name?: string; detail?: string; empty: string; onPress: () => void }) => {
	const { colors } = useTheme();
	return (
		<SelectField
			left={<Ionicons name="location-outline" size={20} color={colors.clientBg} />}
			onPress={onPress}
		>
			<View style={{ flex: 1 }}>
				{name ? (
					<>
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{name}</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={2}>
							{detail}
						</Text>
					</>
				) : (
					<Text style={{ color: colors.textSecondaryLight }}>{empty}</Text>
				)}
			</View>
		</SelectField>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	flush: { margin: 0 },
	center: { flex: 1, alignItems: "center", justifyContent: "center" },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	option: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.md },
	feeRow: { alignSelf: "center", gap: Spacing.lg },
	sumRow: { flexDirection: "row", justifyContent: "space-between" },
	total: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	photo: { width: 72, height: 72, borderRadius: BorderRadius.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm, borderTopWidth: 1 },
	// En tablet el botón no se estira de lado a lado.
	submit: { width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center" },
});
