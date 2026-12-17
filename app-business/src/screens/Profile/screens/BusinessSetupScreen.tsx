import { FormColumns, ColumnBreak } from "@coco/shared/components/FormColumns";
import { useMemo, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import {
	View,
	StyleSheet,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { GENERIC_UPLOAD_ERROR, ImageUploadError } from "@coco/shared/infrastructure/supabase/imageRules";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	FULFILLMENT_LABELS,
	SERVICE_PLACE_LABELS,
} from "@coco/shared/constants";
import type {
	FulfillmentMode,
	ServicePlace,
} from "@coco/shared/core/entities";
import { AddressFields } from "@coco/shared/components/AddressFields";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { CocoLoader, finishLoaderCycle } from "@coco/shared/components/CocoLoader";
import { AddressField, AddressParts, formatAddress, parseAddressParts, validateAddressFields } from "@coco/shared/utils/address";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { MultiDropdown } from "@coco/shared/components/MultiDropdown";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useBusiness, useCatalogs, usePlatformSettings } from "@coco/shared/hooks/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	ScreenHeader,
	InputField,
	NumberStepper,
	ToggleField,
} from "@coco/shared/components";

type FormErrors = Partial<
	Record<"name" | "phone" | "prep" | "minOrder" | "modes" | "places" | "free" | "deliveryCost" | "category" | "vehicles", string>
>;
const FORM_ERROR_KEY: Partial<Record<string, keyof FormErrors>> = {
	name: "name",
	phone: "phone",
	prepTimeMinutes: "prep",
	minOrder: "minOrder",
	deliveryCost: "deliveryCost",
	category: "category",
};

export const BusinessSetupScreen = ({ route, navigation }: any) => {
	const { business } = route.params || {};
	const isEditing = !!business?.id;

	const supabase = useSupabaseContext();
	const storage = useMemo(() => new StorageRepository(supabase), [supabase]);
	const { registerBusiness, updateBusiness, setBusinessActive } =
		useBusiness();

	const [loading, setLoading] = useState(false);
	// Negocio dado de alta en un intento anterior cuya imagen no subió: el reintento lo actualiza, no crea otro.
	const [createdId, setCreatedId] = useState<string | null>(null);
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const { colors } = useTheme();
	const isTablet = useIsTablet();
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
	const [ownPricing, setOwnPricing] = useState(business?.ownDeliveryPricing ?? false);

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
	const catalogs = useCatalogs();
	// Vehículos con los que acepta entregas: mientras no se toque, los guardados (o todos si no hay lista).
	const [pickedVehicles, setPickedVehicles] = useState<string[] | null>(null);
	const vehicleOptions = catalogs.vehicleTypes.map((v) => ({ label: v.label, value: v.id }));
	const vehicles = pickedVehicles ?? business?.deliveryVehicles ?? vehicleOptions.map((o) => o.value);
	const categoryGroups = catalogs.categoryGroups(business?.category);
	// Grupo elegido en el selector; mientras no se toque, es el de la categoría actual.
	const [pickedGroup, setPickedGroup] = useState<string | null>(null);
	const groupId = pickedGroup ?? categoryGroups.find((g) => g.categories.some((c) => c.id === form.category))?.id ?? null;
	const hasDelivery = modes.includes("delivery");
	const hasService = modes.includes("service");
	// Puede vender productos (envío / recoger), dar servicios con cita o las dos cosas: son dos listas en su tienda.
	const hasProducts = hasDelivery || modes.includes("pickup");
	const toggleProducts = () => {
		if (hasProducts && !hasService) return;
		setModes(hasProducts ? ["service"] : ["delivery", "pickup", ...modes.filter((m) => m === "service")]);
		clearError("modes");
	};
	const toggleServices = () => {
		if (hasService && !hasProducts) return;
		setModes(hasService ? modes.filter((m) => m !== "service") : [...modes, "service"]);
	};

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
	const [errors, setErrors] = useState<FormErrors>({});
	const [addressErrors, setAddressErrors] = useState<Partial<Record<AddressField, string>>>({});
	const clearError = (key: keyof FormErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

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
		if (res.error || !res.url) throw new ImageUploadError(res.error ?? GENERIC_UPLOAD_ERROR);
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
		// Al corregir un campo se quita su aviso.
		const errorKey = FORM_ERROR_KEY[key];
		if (errorKey) clearError(errorKey);
	};

	// Los avisos del guardado salen cuando el loader termina su vuelta, no encima de él.
	const endLoading = async () => {
		await finishLoaderCycle();
		setLoading(false);
	};

	const handleSave = async () => {
		// Validaciones (igual para ambos casos): cada error se muestra bajo su campo.
		const phoneDigits = form.phone.replace(/\D/g, "");
		const prepTime = Number(form.prepTimeMinutes);
		const found: FormErrors = {};
		if (!form.name.trim()) found.name = "Escribe el nombre de tu negocio.";
		if (!form.category) found.category = "Elige la categoría de tu negocio.";
		if (!form.phone.trim()) found.phone = "Escribe el WhatsApp de tu negocio.";
		else if (phoneDigits.length !== 10) found.phone = "Escribe tu número a 10 dígitos, sin lada del país.";
		const addressProblems = validateAddressFields(addressParts);
		setAddressErrors(addressProblems);
		// Pedido mínimo y tiempo de preparación solo aplican a quien vende productos.
		if (hasProducts && (!Number.isInteger(prepTime) || prepTime < 5 || prepTime > 180)) found.prep = "Escribe un número de minutos entre 5 y 180.";
		if (hasProducts && (Number.isNaN(Number(form.minOrder)) || Number(form.minOrder) < 0)) found.minOrder = "El pedido mínimo debe ser 0 o mayor.";
		if (modes.length === 0) found.modes = "Elige al menos una forma de entregar tus productos.";
		if (hasService && places.length === 0) found.places = "Indica dónde atiendes: en tu negocio o con visita a domicilio.";
		if (hasDelivery && freeOn && (freeMin.trim() === "" || Number.isNaN(Number(freeMin)) || Number(freeMin) < 0)) {
			found.free = "Escribe desde qué monto el envío es gratis (0 = siempre gratis).";
		}
		if (hasDelivery && vehicles.length === 0) found.vehicles = "Elige al menos un tipo de vehículo para tus entregas.";
		if (hasDelivery && ownPricing && (Number.isNaN(Number(form.deliveryCost)) || Number(form.deliveryCost) < 0)) {
			found.deliveryCost = "El costo de envío debe ser un número válido.";
		}
		setErrors(found);
		if (Object.keys(found).length > 0 || Object.keys(addressProblems).length > 0) return;

		try {
			setLoading(true);

			// Logo y portada se revisan (tamaño y formato) ANTES de guardar nada: así un archivo inválido
			// no deja el negocio a medio guardar y el formulario se conserva para elegir otra imagen.
			for (const [uri, label] of [[logoUri, "el logo"], [coverUri, "la portada"]] as const) {
				const problem = uri ? await storage.checkImage(uri) : null;
				if (problem) {
					await endLoading();
					return showDialog({
						title: `No se pudo usar ${label}`,
						message: problem,
						intent: "error",
					});
				}
			}

			// Si el alta ya se hizo en un intento anterior (falló solo la imagen), se actualiza ese negocio.
			const existingId: string | undefined = business?.id ?? createdId ?? undefined;
			let savedId = existingId as string;
			let created: { id: string } | undefined;
			if (existingId) {
				// CASO EDICIÓN
				await updateBusiness(existingId, {
					name: form.name.trim(),
					category: form.category,
					description: form.description.trim(),
					address: formatAddress(addressParts),
					address_parts: addressParts,
					phone: phoneDigits,
					deliveryCost: Number(form.deliveryCost) || 0,
					own_delivery_pricing: ownPricing,
					free_shipping_min: hasDelivery && freeOn ? Number(freeMin) : null,
					require_delivery_pin: requirePin,
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
					fulfillment_modes: modes,
					service_places: hasService ? places : ["at_business"],
					service_slot_minutes: slotMinutes,
					service_capacity: capacity,
					delivery_vehicles: hasDelivery ? vehicles : null,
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
					own_delivery_pricing: ownPricing,
					free_shipping_min: hasDelivery && freeOn ? Number(freeMin) : null,
					require_delivery_pin: requirePin,
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
					fulfillment_modes: modes,
					service_places: hasService ? places : ["at_business"],
					service_slot_minutes: slotMinutes,
					service_capacity: capacity,
					delivery_vehicles: hasDelivery ? vehicles : null,
				});
			}

			if (created) {
				savedId = created.id;
				setCreatedId(created.id);
			}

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
				} catch (imgError: any) {
					// No se presenta como éxito ni se sale: el formulario conserva todo y «Guardar» reintenta.
					console.error("Error al subir imágenes:", imgError);
					await endLoading();
					return showDialog({
						title: "No se pudo subir la imagen",
						message:
							imgError instanceof ImageUploadError
								? `${imgError.message} Los demás datos sí se guardaron; vuelve a tocar «Guardar» para reintentar.`
								: "No pudimos guardar las imágenes. Los demás datos sí se guardaron; vuelve a tocar «Guardar» para reintentar.",
						intent: "error",
					});
				}
			}

			await endLoading();
			showDialog({
				title: isEditing ? "Cambios guardados" : "¡Bienvenido a Coco!",
				message: isEditing
					? "La información se actualizó con éxito."
					: `${form.name} ha sido registrado. Ya puedes configurar tu catálogo.`,
				intent: "success",
				// Editando se queda en Información; al registrar por primera vez vuelve a la pantalla anterior.
				onConfirm: isEditing ? undefined : () => navigation.goBack(),
			});
		} catch (error: any) {
			console.error("Error al guardar negocio:", error);
			await endLoading();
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
				title={isEditing ? `Editando ${business.name}` : "Cuéntanos sobre tu negocio"}
				subtitle="Esta información será visible para tus clientes."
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
				<FormColumns>
				<View style={[styles.section, { borderColor }]}>
				<Text style={[styles.sectionTitle, { color: textColor }]}>Datos del negocio</Text>
				<Text style={[styles.label, { color: subTextColor, marginTop: 0, marginBottom: 0 }]}>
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
					error={errors.name}
					editable={!loading}
					showLabel={true}
					{...keys.next(0)}
				/>

				<InputField
					label="¿Qué vendes? (Breve reseña)"
					maxLength={500}
					placeholder="Ej. Antojitos mexicanos y aguas frescas"
					value={form.description}
					onChangeText={(text) =>
						handleInputChange("description", text)
					}
					{...keys.field(1)} multiline
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Teléfono"
					placeholder="323 123 4567"
					value={form.phone}
					keyboardType="phone-pad"
					maxLength={14}
					error={errors.phone}
					onChangeText={(text) => handleInputChange("phone", text)}
					editable={!loading}
					showLabel={true}
					{...keys.next(2)}
				/>
				</View>

				<View style={[styles.section, { borderColor }]}>
				<Text style={[styles.sectionTitle, { color: textColor }]}>
					Dirección del negocio
				</Text>
				{!business?.addressParts && !!business?.address && (
					<Text style={[styles.hint, { color: subTextColor }]}>
						Dirección actual: {business.address}. Complétala con los campos de abajo.
					</Text>
				)}
				<AddressFields
					value={addressParts}
					onChange={(v) => {
						setAddressParts(v);
						setAddressErrors({});
					}}
					errors={addressErrors}
					editable={!loading}
					singleColumn
				/>
				</View>

				<ColumnBreak />
				<View style={[styles.section, { borderColor }]}>
					<Text style={[styles.sectionTitle, { color: textColor }]}>
						Categoría
					</Text>
					<CustomDropdown
						placeholder="Grupo"
						colors={colors}
						clearable={false}
						options={categoryGroups.map((g) => ({ label: g.title, value: g.id }))}
						value={groupId}
						onChange={(id) => {
							if (loading || !id || id === groupId) return;
							setPickedGroup(id);
							// Al cambiar de grupo hay que elegir de nuevo la categoría.
							handleInputChange("category", "");
						}}
					/>
					<View style={{ height: Spacing.sm }} />
					<CustomDropdown
						placeholder={groupId ? "Categoría" : "Primero elige un grupo"}
						colors={colors}
						clearable={false}
						disabled={!groupId}
						options={(categoryGroups.find((g) => g.id === groupId)?.categories ?? []).map((c) => ({ label: c.label, value: c.id }))}
						value={form.category || null}
						onChange={(id) => {
							const cat = categoryGroups.flatMap((g) => g.categories).find((c) => c.id === id);
							if (loading || !cat) return;
							handleInputChange("category", cat.id);
							// Solo al registrar: sugiere cómo suele atender ese giro.
							if (!isEditing) {
								setModes(cat.defaultModes);
								setPlaces(cat.defaultPlaces);
							}
						}}
					/>
					{!!errors.category && <Text style={[styles.inlineError, { color: colors.error }]}>{errors.category}</Text>}
				</View>

				<View style={[styles.section, { borderColor, gap: 0 }]}>
					<Text style={[styles.sectionTitle, { color: textColor }]}>
						Tipo de negocio
					</Text>
					<View style={styles.chipWrapper}>
						{chip("Vendo productos", hasProducts, toggleProducts)}
						{chip("Doy servicios con cita", hasService, toggleServices)}
					</View>
					<Text style={[styles.hint, { color: subTextColor }]}>
						{hasProducts && hasService
							? "Tu tienda tendrá dos pestañas: Productos (se piden) y Servicios (se agendan)."
							: hasService
								? "Tus clientes agendan una cita en el horario que atiendes."
								: "Tus clientes piden por la app y recogen o reciben su pedido."}
					</Text>
					{hasProducts && (
						<>
							<Text style={[styles.label, { color: subTextColor, marginTop: 22 }]}>
								Cómo entregas tus productos
							</Text>
							<View style={styles.chipWrapper}>
								{(["delivery", "pickup"] as FulfillmentMode[]).map((m) =>
									chip(FULFILLMENT_LABELS[m], modes.includes(m), () => {
										setModes((prev) => toggle(prev, m));
										clearError("modes");
									}),
								)}
							</View>
							{!!errors.modes && <Text style={[styles.inlineError, { color: colors.error }]}>{errors.modes}</Text>}
						</>
					)}
					{hasService && (
						<>
							<Text
								style={[
									styles.label,
									{ color: subTextColor, marginTop: 22 },
								]}
							>
								Dónde atiendes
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
										() => {
											setPlaces((prev) => toggle(prev, pl));
											clearError("places");
										},
									),
								)}
							</View>
							{!!errors.places && <Text style={[styles.inlineError, { color: colors.error }]}>{errors.places}</Text>}
							<Text style={[styles.label, { color: subTextColor, marginTop: 22 }]}>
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
							<Text style={[styles.hint, { color: subTextColor }]}>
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
									{ color: subTextColor, marginTop: 22 },
								]}
							>
								Vehículos para tus entregas
							</Text>
							<MultiDropdown
								placeholder="Elige uno o varios"
								allLabel="Todos"
								colors={colors}
								options={vehicleOptions}
								values={vehicles}
								onChange={(v) => {
									setPickedVehicles(v);
									clearError("vehicles");
								}}
							/>
							{!!errors.vehicles && <Text style={[styles.inlineError, { color: colors.error }]}>{errors.vehicles}</Text>}
							<Text style={[styles.hint, { color: subTextColor }]}>
								Solo repartidores con alguno de estos vehículos activos reciben tus pedidos.
							</Text>
						</>
					)}
				</View>

				{hasDelivery && (
					<>
					<View style={[styles.section, { borderColor }]}>
						<Text style={[styles.sectionTitle, { color: textColor }]}>Envío a domicilio</Text>
						<ToggleField
							label="Cobrar mis propias tarifas de envío"
							value={ownPricing}
							onValueChange={setOwnPricing}
							disabled={loading}
							activeDescription="El cliente paga las tarifas de envío que fijas por zona en «Zonas que atiendes»."
							inactiveDescription="El cliente paga la tarifa de la app según su zona."
						/>
						{ownPricing ? (
							<>
								<InputField
									label="Costo de envío en tu zona (MXN)"
									placeholder="0.00"
									value={form.deliveryCost}
									keyboardType="numeric"
									maxLength={7}
									error={errors.deliveryCost}
									onChangeText={(text) => handleInputChange("deliveryCost", text)}
									editable={!loading}
									showLabel={true}
									{...keys.next(3)}
								/>
								<Text style={[styles.hint, { color: subTextColor }]}>
									Cada zona adicional que atiendes (otro municipio o una localidad fuera de la ciudad) tiene su propio costo; sin costo no recibe pedidos a
									domicilio.
								</Text>
								{isEditing && (
									<TouchableOpacity
										onPress={() => navigation.navigate("BusinessCoverage", { business })}
										accessibilityRole="button"
										style={{ flexDirection: "row", alignItems: "center", gap: Spacing.xs }}
									>
										<Ionicons name="map-outline" size={18} color={colors.businessBg} />
										<Text style={{ color: colors.businessBg, fontWeight: FontWeight.semibold }}>
											Costo de envío por zona
										</Text>
									</TouchableOpacity>
								)}
							</>
						) : (
							<Text style={[styles.hint, { color: subTextColor }]}>
								El cliente paga la tarifa de la app para la zona donde está (la ves en las tarjetas de tu negocio) y, si lo lleva un
								repartidor independiente, él se queda con ella. Si lo lleva uno de tus repartidores, ese dinero es tuyo.
							</Text>
						)}
					</View>
					<View style={[styles.section, { borderColor }]}>
						<Text style={[styles.sectionTitle, { color: textColor }]}>Envío gratis</Text>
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
									maxLength={7}
									error={errors.free}
									onChangeText={(v) => {
										setFreeMin(v);
										clearError("free");
									}}
									editable={!loading}
									showLabel={true}
									{...keys.next(4)}
								/>
								<Text style={[styles.hint, { color: subTextColor }]}>
									{ownPricing
										? "El envío gratis corre por tu cuenta."
										: business?.freeShippingSponsor === "coco"
											? "Coco te abona el envío gratis (con un tope semanal) y se descuenta de lo que pagas en el corte."
											: "El envío gratis corre por tu cuenta: el repartidor cobra su parte del efectivo y tú recibes el pedido menos esa parte."}
								</Text>
								{!ownPricing && deliverySettings?.delivery_free_requires_fee_cover !== 0 && (
									<Text style={[styles.hint, { color: subTextColor }]}>
										Con tarifa de la app el envío solo es gratis si el subtotal alcanza la tarifa de la zona del cliente: con menos, el cliente paga el envío.
									</Text>
								)}
							</>
						)}
					</View>
					<View style={[styles.section, { borderColor }]}>
						<Text style={[styles.sectionTitle, { color: textColor }]}>Entrega con PIN</Text>
						<View style={styles.chipWrapper}>
							{chip("Pedir PIN al entregar", requirePin, () => setRequirePin(true))}
							{chip("Sin PIN", !requirePin, () => setRequirePin(false))}
						</View>
						<Text style={[styles.hint, { color: subTextColor }]}>
							{requirePin
								? "El cliente da un PIN de 4 dígitos al repartidor al recibir. Si no lo recuerda, el repartidor te llama y tú lo liberas desde el pedido."
								: "El repartidor confirma la entrega sin pedir PIN. Aplica a los pedidos nuevos."}
						</Text>
					</View>
					</>
				)}

				{hasProducts && (
				<View style={[styles.section, { borderColor }]}>
				<Text style={[styles.sectionTitle, { color: textColor }]}>Pedidos</Text>
				<InputField
					label="Pedido mínimo (MXN, 0 = sin mínimo)"
					placeholder="0"
					value={form.minOrder}
					keyboardType="numeric"
					maxLength={7}
					error={errors.minOrder}
					onChangeText={(text) => handleInputChange("minOrder", text)}
					editable={!loading}
					showLabel={true}
					{...keys.next(5)}
				/>

				<InputField
					label="Tiempo de preparación (minutos)"
					placeholder="20"
					value={form.prepTimeMinutes}
					keyboardType="number-pad"
					maxLength={3}
					error={errors.prep}
					onChangeText={(text) =>
						handleInputChange("prepTimeMinutes", text)
					}
					editable={!loading}
					showLabel={true}
					{...keys.last(6, handleSave, loading)}
				/>
				</View>
				)}

				</FormColumns>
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
				{(Object.values(errors).some(Boolean) || Object.keys(addressErrors).length > 0) && (
					<Text style={[styles.inlineError, { color: colors.error, marginBottom: 8 }]}>
						Revisa los campos marcados en rojo para continuar.
					</Text>
				)}
				<View style={[styles.actions, { marginBottom: Math.max(insets.bottom, 12) }]}>
					{isEditing && business.status !== "suspended" && (
						<TouchableOpacity
							style={[
								styles.deactivate,
								isTablet ? styles.deactivateWide : styles.deactivateIcon,
								{ borderColor: isInactive ? colors.businessBg : colors.error, backgroundColor: colors.surfaceLight },
							]}
							onPress={handleToggleActive}
							disabled={loading}
							activeOpacity={0.8}
							accessibilityRole="button"
							accessibilityLabel={isInactive ? "Reactivar negocio" : "Desactivar negocio"}
						>
							{isTablet ? (
								<Text style={{ color: isInactive ? colors.businessBg : colors.error, fontWeight: FontWeight.semibold }}>
									{isInactive ? "Reactivar negocio" : "Desactivar negocio"}
								</Text>
							) : (
								<Ionicons
									name={isInactive ? "play-circle-outline" : "pause-circle-outline"}
									size={24}
									color={isInactive ? colors.businessBg : colors.error}
								/>
							)}
						</TouchableOpacity>
					)}
					<PrimaryButton
						title="Guardar Cambios"
						onPress={handleSave}
						loading={loading}
						style={styles.save}
					/>
				</View>
			</View>
			<CocoLoader overlay visible={loading} color={colors.businessBg} label={isEditing ? "Guardando cambios…" : "Registrando tu negocio…"} />
		</View>
	);
};

const styles = StyleSheet.create({
	inlineError: { fontSize: FontSize.sm, marginLeft: 4, marginTop: 4 },
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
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
	// Bloque encerrado con título: separa temas distintos para que un texto de ayuda no parezca del campo de abajo.
	section: { marginTop: Spacing.lg, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.md, gap: Spacing.sm },
	sectionTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	// Ayuda de un campo: pegada a él, más chica y con aire.
	hint: { fontSize: FontSize.sm, lineHeight: 19, marginTop: 6 },
	actions: { flexDirection: "row", gap: Spacing.sm, alignItems: "center", justifyContent: "center" },
	deactivate: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 48, alignItems: "center", justifyContent: "center" },
	deactivateWide: { paddingHorizontal: Spacing.lg },
	deactivateIcon: { width: 48 },
	save: { flex: 1, width: "auto", maxWidth: 420 },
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
	customChipText: {
		fontSize: 14,
	},
});
