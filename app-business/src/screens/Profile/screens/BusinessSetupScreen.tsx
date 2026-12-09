import { useMemo, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import {
	View,
	StyleSheet,
	Platform,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	FULFILLMENT_LABELS,
	SERVICE_PLACE_LABELS,
} from "@coco/shared/constants";
import type {
	DeliveryMode,
	FulfillmentMode,
	ServicePlace,
	VehicleType,
} from "@coco/shared/core/entities";
import { AddressFields } from "@coco/shared/components/AddressFields";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { AddressParts, formatAddress, parseAddressParts, validateAddress } from "@coco/shared/utils/address";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useBusiness, useCatalogs, usePlatformSettings } from "@coco/shared/hooks/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	ScreenHeader,
	InputField,
	NumberStepper,
} from "@coco/shared/components";

export const BusinessSetupScreen = ({ route, navigation }: any) => {
	const { business } = route.params || {};
	const isEditing = !!business?.id;

	const supabase = useSupabaseContext();
	const storage = useMemo(() => new StorageRepository(supabase), [supabase]);
	const { registerBusiness, updateBusiness, setBusinessActive } =
		useBusiness();

	const [loading, setLoading] = useState(false);
	const { showDialog } = useDialog();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;

	const [form, setForm] = useState({
		name: business?.name || "",
		category: business?.category || ("food" as any),
		description: business?.description || "",
		phone: business?.phone || "",
		deliveryCost: business?.deliveryCost?.toString() || "20",
		prepTimeMinutes: business?.prepTimeMinutes?.toString() || "20",
		minOrder: business?.minOrder?.toString() || "0",
	});
	// Dirección por campos (país → estado → municipio → calle). Un negocio anterior solo tiene el texto libre.
	const [addressParts, setAddressParts] = useState<AddressParts>(() => parseAddressParts(business?.addressParts));
	// Quién reparte y envío gratis. Con repartidor independiente la tarifa la fija Coco.
	const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(business?.deliveryMode ?? "both");
	const [freeOn, setFreeOn] = useState(business?.freeShippingMin !== undefined);
	const [freeMin, setFreeMin] = useState(business?.freeShippingMin?.toString() ?? "200");
	// PIN de entrega: el cliente lo da al repartidor. Si lo olvida, el negocio lo libera desde el pedido.
	const [requirePin, setRequirePin] = useState(business?.requireDeliveryPin ?? true);
	const deliverySettings = usePlatformSettings("delivery_");
	// Cómo atiende el negocio: envío, recoger en el negocio y/o servicio con cita.
	const [modes, setModes] = useState<FulfillmentMode[]>(
		business?.fulfillmentModes ?? ["delivery", "pickup"],
	);
	const [places, setPlaces] = useState<ServicePlace[]>(
		business?.servicePlaces ?? ["at_business"],
	);
	const [slotMinutes, setSlotMinutes] = useState<number>(
		business?.serviceSlotMinutes ?? 60,
	);
	const [capacity, setCapacity] = useState<number>(
		business?.serviceCapacity ?? 1,
	);
	const [minVehicle, setMinVehicle] = useState<VehicleType | null>(
		business?.deliveryMinVehicle ?? null,
	);
	const catalogs = useCatalogs();
	const hasDelivery = modes.includes("delivery");
	const hasService = modes.includes("service");

	const toggle = <T,>(list: T[], item: T) =>
		list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

	// Imágenes nuevas elegidas (URI local); si es null se conserva la actual.
	const [logoUri, setLogoUri] = useState<string | null>(null);
	const [coverUri, setCoverUri] = useState<string | null>(null);
	const [removeLogo, setRemoveLogo] = useState(false);
	const [removeCover, setRemoveCover] = useState(false);
	const shownLogo = removeLogo ? null : (logoUri ?? business?.logoUrl);
	const shownCover = removeCover ? null : (coverUri ?? business?.coverUrl);
	const isInactive = business?.status === "inactive";

	const pickImage = async (
		aspect: [number, number],
		onPick: (uri: string) => void,
	) => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			return showDialog({
				title: "Permiso denegado",
				message: "Necesitamos permiso para acceder a tus fotos.",
				intent: "error",
			});
		}
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect,
			quality: 0.6,
		});
		if (!result.canceled) onPick(result.assets[0].uri);
	};

	const uploadBusinessImage = async (
		uri: string,
		businessId: string,
		kind: "logo" | "cover",
	) => {
		const res = await storage.uploadImage(
			uri,
			"merchants",
			businessId,
			[kind],
			kind,
		);
		if (res.error || !res.url) throw new Error(res.error ?? "Sin URL");
		return `${res.url}?t=${Date.now()}`;
	};

	const handleToggleActive = () => {
		showDialog({
			title: isInactive ? "Reactivar negocio" : "Desactivar negocio",
			message: isInactive
				? "Tu negocio volverá a estar disponible. Podrás abrirlo cuando quieras."
				: "Tu negocio dejará de recibir pedidos y no aparecerá a los clientes. Tu catálogo y tu información se conservan y puedes reactivarlo cuando quieras.",
			intent: isInactive ? "success" : "error",
			type: "options",
			onConfirm: () => {
				(async () => {
					try {
						await setBusinessActive(business.id, isInactive);
						navigation.goBack();
					} catch (error: any) {
						showDialog({
							title: "No se pudo completar",
							message:
								error?.message ??
								"Inténtalo de nuevo en un momento.",
							intent: "error",
						});
					}
				})();
			},
		});
	};

	const handleInputChange = (key: keyof typeof form, value: string) => {
		setForm((prev) => ({ ...prev, [key]: value }));
	};

	const handleSave = async () => {
		// Validaciones (igual para ambos casos)
		const phoneDigits = form.phone.replace(/\D/g, "");
		if (!form.name.trim() || !form.phone.trim()) {
			return showDialog({
				title: "Campos incompletos",
				message:
					"Necesitamos el nombre y el WhatsApp de tu negocio.",
				intent: "error",
			});
		}
		const addressProblem = validateAddress(addressParts);
		if (addressProblem) {
			return showDialog({
				title: "Dirección incompleta",
				message: addressProblem,
				intent: "error",
			});
		}

		if (phoneDigits.length !== 10) {
			return showDialog({
				title: "Teléfono inválido",
				message: "Escribe tu número a 10 dígitos, sin lada del país.",
				intent: "error",
			});
		}
		const prepTime = Number(form.prepTimeMinutes);
		if (!Number.isInteger(prepTime) || prepTime < 5 || prepTime > 180) {
			return showDialog({
				title: "Tiempo de preparación",
				message: "Escribe un número de minutos entre 5 y 180.",
				intent: "error",
			});
		}
		if (Number.isNaN(Number(form.minOrder)) || Number(form.minOrder) < 0) {
			return showDialog({
				title: "Pedido mínimo",
				message: "El pedido mínimo debe ser 0 o mayor.",
				intent: "error",
			});
		}
		if (modes.length === 0) {
			return showDialog({
				title: "Cómo atiendes",
				message: "Elige al menos una forma de atender a tus clientes.",
				intent: "error",
			});
		}
		if (hasService && places.length === 0) {
			return showDialog({
				title: "Lugar del servicio",
				message: "Indica dónde das el servicio: en tu negocio o en casa del cliente.",
				intent: "error",
			});
		}
		if (hasDelivery && freeOn && (freeMin.trim() === "" || Number.isNaN(Number(freeMin)) || Number(freeMin) < 0)) {
			return showDialog({
				title: "Envío gratis",
				message: "Escribe desde qué monto el envío es gratis (0 = siempre gratis).",
				intent: "error",
			});
		}
		if (
			hasDelivery &&
			deliveryMode === "own" &&
			(Number.isNaN(Number(form.deliveryCost)) ||
				Number(form.deliveryCost) < 0)
		) {
			return showDialog({
				title: "Error de costo",
				message: "El costo de envío debe ser un número válido.",
				intent: "error",
			});
		}

		try {
			setLoading(true);

			let savedId: string = business?.id;
			let created: { id: string } | undefined;
			if (isEditing) {
				// CASO EDICIÓN
				await updateBusiness(business.id, {
					name: form.name.trim(),
					category: form.category,
					description: form.description.trim(),
					address: formatAddress(addressParts),
					address_parts: addressParts,
					phone: phoneDigits,
					deliveryCost: Number(form.deliveryCost) || 0,
					delivery_mode: deliveryMode,
					free_shipping_min: hasDelivery && freeOn ? Number(freeMin) : null,
					require_delivery_pin: requirePin,
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
					fulfillment_modes: modes,
					service_places: hasService ? places : ["at_business"],
					service_slot_minutes: slotMinutes,
					service_capacity: capacity,
					delivery_min_vehicle: hasDelivery ? minVehicle : null,
				});
			} else {
				// CASO CREACIÓN DESDE CERO
				created = await registerBusiness({
					name: form.name.trim(),
					category: form.category,
					description: form.description.trim(),
					address: formatAddress(addressParts),
					address_parts: addressParts,
					phone: phoneDigits,
					deliveryCost: Number(form.deliveryCost) || 0,
					delivery_mode: deliveryMode,
					free_shipping_min: hasDelivery && freeOn ? Number(freeMin) : null,
					require_delivery_pin: requirePin,
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
					fulfillment_modes: modes,
					service_places: hasService ? places : ["at_business"],
					service_slot_minutes: slotMinutes,
					service_capacity: capacity,
					delivery_min_vehicle: hasDelivery ? minVehicle : null,
				});
			}

			if (!isEditing && created) savedId = created.id;

			// Imágenes: se suben ya con el id del negocio y se guardan sus URLs
			if (logoUri || coverUri || removeLogo || removeCover) {
				const images: {
					logoUrl?: string | null;
					coverUrl?: string | null;
				} = {};
				try {
					if (logoUri)
						images.logoUrl = await uploadBusinessImage(
							logoUri,
							savedId,
							"logo",
						);
					if (coverUri)
						images.coverUrl = await uploadBusinessImage(
							coverUri,
							savedId,
							"cover",
						);
					if (removeLogo && !logoUri) {
						images.logoUrl = null;
						await storage.deleteFolder("merchants", savedId, [
							"logo",
						]);
					}
					if (removeCover && !coverUri) {
						images.coverUrl = null;
						await storage.deleteFolder("merchants", savedId, [
							"cover",
						]);
					}
					await updateBusiness(savedId, images);
				} catch (imgError) {
					console.error("Error al subir imágenes:", imgError);
					return showDialog({
						title: "Negocio guardado sin imágenes",
						message:
							"Los datos se guardaron, pero no pudimos subir las imágenes. Edita el negocio para intentarlo de nuevo.",
						intent: "error",
						onConfirm: () => navigation.goBack(),
					});
				}
			}

			showDialog({
				title: isEditing ? "Cambios guardados" : "¡Bienvenido a Coco!",
				message: isEditing
					? "La información se actualizó con éxito."
					: `${form.name} ha sido registrado. Ya puedes configurar tu catálogo.`,
				intent: "success",
				onConfirm: () => navigation.goBack(),
			});
		} catch (error: any) {
			console.error("Error al guardar negocio:", error);
			showDialog({
				title: "Error",
				message: "No pudimos guardar los cambios. Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	const chip = (label: string, active: boolean, onPress: () => void) => (
		<TouchableOpacity
			key={label}
			style={[
				styles.customChip,
				{ borderColor, backgroundColor: colors.surfaceLight },
				active && {
					backgroundColor: colors.businessBg,
					borderColor: colors.businessBg,
				},
			]}
			onPress={() => !loading && onPress()}
			disabled={loading}
			activeOpacity={0.7}
		>
			<Text
				style={[
					styles.customChipText,
					{ color: subTextColor },
					active && { color: colors.textOnPrimary, fontWeight: "600" },
				]}
			>
				{label}
			</Text>
		</TouchableOpacity>
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={isEditing ? "Editar Negocio" : "Registrar Negocio"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<KeyboardAwareScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={16}
				showsVerticalScrollIndicator={false}
			>
				<Text style={[styles.headerTitle, { color: textColor }]}>
					{isEditing
						? `Editando ${business.name}`
						: "Cuéntanos sobre tu negocio"}
				</Text>
				<Text style={[styles.headerSub, { color: subTextColor }]}>
					Esta información será visible para tus clientes.
				</Text>

				<Text style={[styles.label, { color: subTextColor }]}>
					Portada y logo
				</Text>
				<TouchableOpacity
					style={[
						styles.cover,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() =>
						pickImage([16, 9], (uri) => {
							setCoverUri(uri);
							setRemoveCover(false);
						})
					}
					disabled={loading}
					activeOpacity={0.8}
				>
					{/* Sin portada se ve la imagen por defecto de Coco, con la invitación a agregar una. */}
					<BusinessImage kind="cover" uri={shownCover} style={styles.coverImage} />
					{!shownCover && (
						<View style={[styles.imageEmpty, StyleSheet.absoluteFill, { justifyContent: "flex-end", paddingBottom: 10 }]}>
							<Text style={{ color: subTextColor, fontWeight: FontWeight.semibold }}>
								Toca para agregar portada
							</Text>
						</View>
					)}
				</TouchableOpacity>
				<TouchableOpacity
					style={[
						styles.logo,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() =>
						pickImage([1, 1], (uri) => {
							setLogoUri(uri);
							setRemoveLogo(false);
						})
					}
					disabled={loading}
					activeOpacity={0.8}
				>
					<BusinessImage kind="logo" uri={shownLogo} style={styles.logoImage} />
					<View
						style={[
							styles.logoBadge,
							{ backgroundColor: colors.businessBg },
						]}
					>
						<Ionicons name="camera" size={12} color={colors.textOnPrimary} />
					</View>
				</TouchableOpacity>

				{(shownLogo || shownCover) && (
					<View style={styles.removeRow}>
						{shownLogo && (
							<TouchableOpacity
								onPress={() => {
									setLogoUri(null);
									setRemoveLogo(true);
								}}
							>
								<Text style={{ color: colors.error }}>
									Quitar logo
								</Text>
							</TouchableOpacity>
						)}
						{shownCover && (
							<TouchableOpacity
								onPress={() => {
									setCoverUri(null);
									setRemoveCover(true);
								}}
							>
								<Text style={{ color: colors.error }}>
									Quitar portada
								</Text>
							</TouchableOpacity>
						)}
					</View>
				)}

				<InputField
					label="Nombre comercial"
					maxLength={80}
					placeholder="Ej. Tacos El Pastor"
					value={form.name}
					onChangeText={(text) => handleInputChange("name", text)}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="¿Qué vendes? (Breve reseña)"
					maxLength={500}
					placeholder="Ej. Antojitos mexicanos y aguas frescas"
					value={form.description}
					onChangeText={(text) =>
						handleInputChange("description", text)
					}
					multiline
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Teléfono"
					placeholder="323 123 4567"
					value={form.phone}
					keyboardType="phone-pad"
					onChangeText={(text) => handleInputChange("phone", text)}
					editable={!loading}
					showLabel={true}
				/>

				<View style={styles.divider}>
					<Text style={[styles.label, { color: subTextColor }]}>
						Categoría
					</Text>
					{catalogs.categoryGroups(business?.category).map((group) => (
					<View key={group.id}>
						<Text style={[styles.label, { color: subTextColor, marginTop: 8 }]}>
							{group.title}
						</Text>
						<View style={styles.chipWrapper}>
						{group.categories.map((cat) => {
							const item = { id: cat.id, name: cat.label };
							const isActive = form.category === item.id;
							return (
								<TouchableOpacity
									key={item.id}
									style={[
										styles.customChip,
										{
											borderColor: borderColor,
											backgroundColor:
												colors.surfaceLight,
										},
										isActive && {
											backgroundColor: colors.businessBg,
											borderColor: colors.businessBg,
										},
									]}
									onPress={() => {
										if (loading) return;
										handleInputChange("category", item.id);
										// Solo al registrar: sugiere cómo suele atender ese giro.
										if (!isEditing) {
											setModes(cat.defaultModes);
											setPlaces(cat.defaultPlaces);
										}
									}}
									disabled={loading}
									activeOpacity={0.7}
								>
									<Text
										style={[
											styles.customChipText,
											{ color: subTextColor },
											isActive && {
												color: colors.textOnPrimary,
												fontWeight: "600",
											},
										]}
									>
										{item.name}
									</Text>
								</TouchableOpacity>
							);
						})}
						</View>
					</View>
					))}
				</View>

				<View style={styles.divider}>
					<Text style={[styles.label, { color: subTextColor }]}>
						Cómo atiendes a tus clientes
					</Text>
					<View style={styles.chipWrapper}>
						{(Object.keys(FULFILLMENT_LABELS) as FulfillmentMode[]).map(
							(m) =>
								chip(FULFILLMENT_LABELS[m], modes.includes(m), () =>
									setModes((prev) => toggle(prev, m)),
								),
						)}
					</View>
					{hasService && (
						<>
							<Text
								style={[
									styles.label,
									{ color: subTextColor, marginTop: 14 },
								]}
							>
								Dónde das el servicio
							</Text>
							<View style={styles.chipWrapper}>
								{(
									Object.keys(
										SERVICE_PLACE_LABELS,
									) as ServicePlace[]
								).map((pl) =>
									chip(
										SERVICE_PLACE_LABELS[pl],
										places.includes(pl),
										() => setPlaces((prev) => toggle(prev, pl)),
									),
								)}
							</View>
							<Text style={[styles.label, { color: subTextColor }]}>
								Cada cuánto puede empezar una cita
							</Text>
							<View style={styles.chipWrapper}>
								{[...new Set([15, 30, 45, 60, 90, 120, slotMinutes])]
									.sort((a, b) => a - b)
									.map((m) =>
										chip(
											m >= 60 && m % 60 === 0 ? `${m / 60} h` : `${m} min`,
											slotMinutes === m,
											() => setSlotMinutes(m),
										),
									)}
							</View>
							<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
								{`El cliente verá horarios cada ${slotMinutes} minutos dentro de tu horario de atención. Cada servicio dura lo que le fijes en su ficha.`}
							</Text>
							<NumberStepper
								label="Citas a la vez"
								description="Cuántas personas puedes atender al mismo tiempo."
								value={capacity}
								min={1}
								max={50}
								onChange={setCapacity}
							/>
						</>
					)}
					{hasDelivery && (
						<>
							<Text
								style={[
									styles.label,
									{ color: subTextColor, marginTop: 14 },
								]}
							>
								Vehículo mínimo para tus entregas
							</Text>
							<View style={styles.chipWrapper}>
								{chip("Cualquiera", minVehicle === null, () =>
									setMinVehicle(null),
								)}
								{catalogs.vehicleTypes.map((v) =>
									chip(v.label, minVehicle === v.id, () =>
										setMinVehicle(v.id),
									),
								)}
							</View>
						</>
					)}
				</View>

				<Text style={{ color: textColor, fontWeight: FontWeight.bold, fontSize: FontSize.md }}>
					Dirección del negocio
				</Text>
				{!business?.addressParts && !!business?.address && (
					<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
						Dirección actual: {business.address}. Complétala con los campos de abajo.
					</Text>
				)}
				<AddressFields value={addressParts} onChange={setAddressParts} editable={!loading} />

				{hasDelivery && (
					<View style={{ gap: Spacing.sm }}>
						<Text style={{ color: subTextColor, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
							¿Quién reparte tus pedidos?
						</Text>
						<View style={styles.chipWrapper}>
							{chip("Mis repartidores", deliveryMode === "own", () => setDeliveryMode("own"))}
							{chip("Independientes", deliveryMode === "independent", () => setDeliveryMode("independent"))}
							{chip("Ambos", deliveryMode === "both", () => setDeliveryMode("both"))}
						</View>
						{deliveryMode === "own" ? (
							<InputField
								label="Costo de envío (MXN)"
								placeholder="0.00"
								value={form.deliveryCost}
								keyboardType="numeric"
								onChangeText={(text) => handleInputChange("deliveryCost", text)}
								editable={!loading}
								showLabel={true}
							/>
						) : (
							<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
								El cliente paga la tarifa de Coco (desde ${(deliverySettings?.delivery_base_fee ?? 0).toFixed(0)}, según
								la distancia) y el repartidor independiente se queda con ella.
								{deliveryMode === "both"
									? " Si lo lleva uno de tus repartidores, ese dinero es tuyo."
									: ""}
							</Text>
						)}
						<View style={styles.chipWrapper}>
							{chip("Sin envío gratis", !freeOn, () => setFreeOn(false))}
							{chip("Envío gratis desde un monto", freeOn, () => setFreeOn(true))}
						</View>
						{freeOn && (
							<>
								<InputField
									label="Subtotal mínimo para envío gratis (MXN, 0 = siempre)"
									placeholder="200"
									value={freeMin}
									keyboardType="numeric"
									onChangeText={setFreeMin}
									editable={!loading}
									showLabel={true}
								/>
								<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
									{deliveryMode === "own"
										? "El envío gratis corre por tu cuenta."
										: business?.freeShippingSponsor === "coco"
											? "Coco te abona el envío gratis (con un tope semanal) y se descuenta de lo que pagas en el corte."
											: "El envío gratis corre por tu cuenta: el repartidor cobra su parte del efectivo y tú recibes el pedido menos esa parte."}
								</Text>
								{deliveryMode !== "own" && deliverySettings?.delivery_free_requires_fee_cover !== 0 && (
									<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
										{`Con repartidor independiente el envío solo es gratis si el subtotal alcanza la tarifa del repartidor (hoy $${deliverySettings?.delivery_base_fee ?? 20}): con menos, el cliente paga el envío.`}
									</Text>
								)}
							</>
						)}
						<View style={styles.chipWrapper}>
							{chip("Pedir PIN al entregar", requirePin, () => setRequirePin(true))}
							{chip("Sin PIN", !requirePin, () => setRequirePin(false))}
						</View>
						<Text style={{ color: subTextColor, fontSize: FontSize.sm }}>
							{requirePin
								? "El cliente da un PIN de 4 dígitos al repartidor al recibir. Si no lo recuerda, el repartidor te llama y tú lo liberas desde el pedido."
								: "El repartidor confirma la entrega sin pedir PIN. Aplica a los pedidos nuevos."}
						</Text>
					</View>
				)}

				<InputField
					label="Pedido mínimo (MXN, 0 = sin mínimo)"
					placeholder="0"
					value={form.minOrder}
					keyboardType="numeric"
					onChangeText={(text) => handleInputChange("minOrder", text)}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Tiempo de preparación (minutos)"
					placeholder="20"
					value={form.prepTimeMinutes}
					keyboardType="number-pad"
					onChangeText={(text) =>
						handleInputChange("prepTimeMinutes", text)
					}
					editable={!loading}
					showLabel={true}
				/>

				{isEditing && business.status !== "suspended" && (
					<TouchableOpacity
						style={[
							styles.dangerRow,
							{
								borderColor: isInactive
									? colors.businessBg
									: colors.error,
							},
						]}
						onPress={handleToggleActive}
						disabled={loading}
						activeOpacity={0.7}
					>
						<Ionicons
							name={isInactive ? "play-circle" : "pause-circle"}
							size={22}
							color={
								isInactive ? colors.businessBg : colors.error
							}
						/>
						<Text
							style={{
								color: isInactive
									? colors.businessBg
									: colors.error,
								fontWeight: FontWeight.bold,
							}}
						>
							{isInactive
								? "Reactivar negocio"
								: "Desactivar negocio"}
						</Text>
					</TouchableOpacity>
				)}
			</KeyboardAwareScrollView>
			<View
				style={[
					styles.bottomContainer,
					{
						borderTopColor: borderColor,
						backgroundColor: colors.backgroundLight,
					},
				]}
			>
				<PrimaryButton
					title="Guardar Cambios"
					onPress={handleSave}
					loading={loading}
					marginBottom={Platform.OS === "ios" ? insets.bottom : 12}
				/>
			</View>
			{loading && <CocoLoader overlay color={colors.businessBg} label={isEditing ? "Guardando cambios…" : "Registrando tu negocio…"} />}
		</View>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	headerTitle: {
		fontSize: FontSize.lg,
		fontWeight: "800",
		marginTop: 10,
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: 20,
		marginTop: 4,
	},
	label: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: 8,
		marginTop: 15,
	},
	divider: {
		marginVertical: 5,
	},
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},

	chipWrapper: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginTop: 5,
	},
	customChip: {
		paddingVertical: 8,
		paddingHorizontal: 16,
		borderRadius: 8,
		borderWidth: 1,
		// Al usar flex-start evitamos que el chip intente estirarse para llenar espacio
		alignSelf: "flex-start",
	},
	removeRow: {
		flexDirection: "row",
		gap: 20,
		marginTop: 8,
		marginLeft: 16,
	},
	cover: {
		height: 140,
		borderRadius: 8,
		borderWidth: 1,
		overflow: "hidden",
	},
	coverImage: { width: "100%", height: "100%" },
	imageEmpty: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
	},
	logo: {
		width: 80,
		height: 80,
		borderRadius: 40,
		borderWidth: 1,
		marginTop: -36,
		marginLeft: 16,
		alignItems: "center",
		justifyContent: "center",
	},
	logoImage: { width: "100%", height: "100%", borderRadius: 40 },
	logoBadge: {
		position: "absolute",
		right: 0,
		bottom: 0,
		width: 24,
		height: 24,
		borderRadius: 8,
		alignItems: "center",
		justifyContent: "center",
	},
	dangerRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 8,
		borderWidth: 1,
		borderRadius: 8,
		paddingVertical: 14,
		marginTop: 28,
	},
	customChipText: {
		fontSize: 14,
	},
});
