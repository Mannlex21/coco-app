import { friendlyError } from "@coco/shared/utils/friendlyError";
import { FieldError } from "@coco/shared/components/FieldError";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { FormBlock, FormColumns } from "@coco/shared/components/FormColumns";
import { countOf } from "@coco/shared/utils/plural";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { SettingList, type Setting } from "@/components/SettingList";
import { FieldLabel, FormSection, FormSubsection } from "@coco/shared/components/FormHeadings";
import { useAddressMap } from "@coco/shared/hooks/useAddressMap";
import { isValidGeo } from "@coco/shared/utils/maps";
import { useEffect, useMemo, useRef, useState } from "react";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import {
	View,
	StyleSheet,
	TouchableOpacity,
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
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { MultiDropdown } from "@coco/shared/components/MultiDropdown";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useBusiness, useCatalogs, usePlatformSettings } from "@coco/shared/hooks/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	SecondaryButton,
	ScreenHeader,
	InputField,
	NumberStepper,
	ToggleField,
} from "@coco/shared/components";

type FormErrors = Partial<
	Record<"name" | "phone" | "prep" | "minOrder" | "modes" | "places" | "free" | "deliveryCost" | "category" | "vehicles" | "pin", string>
>;
type Section = "basics" | "photos" | "address" | "modes" | "orders" | "fees" | "free" | "vehicles";
/** Dónde está el campo de cada aviso; los de la dirección no figuran. */
const ERROR_SECTION: Partial<Record<string, Section>> = {
	name: "basics",
	phone: "basics",
	category: "basics",
	modes: "modes",
	places: "modes",
	prep: "orders",
	minOrder: "orders",
	deliveryCost: "fees",
	free: "free",
	vehicles: "vehicles",
};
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
	const PinField = useAddressMap();
	/** Punto del local en el mapa. */
	const [pin, setPin] = useState(isValidGeo(business?.location) ? business.location : null);
	// Quién reparte y envío gratis. Con repartidor independiente la tarifa la fija Coco.
	const [ownPricing, setOwnPricing] = useState(business?.ownDeliveryPricing ?? false);

	const [freeOn, setFreeOn] = useState(business?.freeShippingMin !== undefined);
	const [freeMin, setFreeMin] = useState(business?.freeShippingMin?.toString() ?? "200");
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
	/** Hoja de opciones de la imagen que se tocó. */
	const [imageSheet, setImageSheet] = useState<"logo" | "cover" | null>(null);
	const isInactive = business?.status === "inactive";
	const [errors, setErrors] = useState<FormErrors>({});
	const [addressErrors, setAddressErrors] = useState<Partial<Record<AddressField, string>>>({});
	const validation = useFormErrors();
	const clearError = (key: keyof FormErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

	// El selector se abre con la hoja todavía puesta: en iOS, abrirlo mientras se cierra traba la pantalla.
	const pickImage = async (kind: "logo" | "cover") => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			setImageSheet(null);
			return showDialog({
				title: "Permiso denegado",
				message: "Necesitamos permiso para acceder a tus fotos.",
				intent: "error",
			});
		}
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect: kind === "logo" ? [1, 1] : [16, 9],
			quality: 0.6,
		});
		setImageSheet(null);
		if (result.canceled) return;
		const uri = result.assets[0].uri;
		if (kind === "logo") {
			setLogoUri(uri);
			setRemoveLogo(false);
		} else {
			setCoverUri(uri);
			setRemoveCover(false);
		}
	};

	/** Se borra al guardar. */
	const removeImage = (kind: "logo" | "cover") => {
		setImageSheet(null);
		if (kind === "logo") {
			setLogoUri(null);
			setRemoveLogo(true);
		} else {
			setCoverUri(null);
			setRemoveCover(true);
		}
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

	// Validaciones (igual para alta y edición): cada error se muestra bajo su campo.
	const findProblems = () => {
		const phoneDigits = form.phone.replace(/\D/g, "");
		const prepTime = Number(form.prepTimeMinutes);
		const found: FormErrors = {};
		if (!form.name.trim()) found.name = "Escribe el nombre de tu negocio";
		if (!form.category) found.category = "Elige la categoría";
		if (!form.phone.trim()) found.phone = "Escribe el WhatsApp del negocio";
		else if (phoneDigits.length !== 10) found.phone = "Escribe tu número a 10 dígitos";
		const addressProblems = validateAddressFields(addressParts);
		// Pedido mínimo y tiempo de preparación solo aplican a quien vende productos.
		if (hasProducts && (!Number.isInteger(prepTime) || prepTime < 5 || prepTime > 180)) found.prep = "Entre 5 y 180 minutos";
		if (hasProducts && (Number.isNaN(parseAmount(form.minOrder)) || parseAmount(form.minOrder) < 0)) found.minOrder = "El mínimo debe ser 0 o mayor";
		if (modes.length === 0) found.modes = "Elige una forma de entrega";
		if (hasService && places.length === 0) found.places = "Indica dónde atiendes";
		if (hasDelivery && freeOn && (freeMin.trim() === "" || Number.isNaN(parseAmount(freeMin)) || parseAmount(freeMin) < 0)) {
			found.free = "Escribe desde qué monto el envío es gratis (0 = siempre gratis).";
		}
		if (hasDelivery && vehicles.length === 0) found.vehicles = "Elige al menos un vehículo";
		if (hasDelivery && ownPricing && (Number.isNaN(parseAmount(form.deliveryCost)) || parseAmount(form.deliveryCost) < 0)) {
			found.deliveryCost = "Escribe un costo válido";
		}
		// Con mapa el pin es obligatorio: de él salen la recogida del repartidor y el mapa del cliente.
		if (PinField && !pin) found.pin = "Mueve el mapa y marca el pin de tu negocio.";
		return { found, addressProblems };
	};

	const showProblem = (key: string) => {
		const target: Section = ERROR_SECTION[key] ?? "address";
		if (isEditing) return setSection(target);
		// En el alta, lo de un paso se ve en su paso; lo opcional abre su sección.
		if (target === "basics") (setSection(null), setStep(1));
		else if (target === "address") (setSection(null), setStep(2));
		else if (target === "modes") (setSection(null), setStep(3));
		else (setStep(3), setSection(target));
	};

	const nextStep = () => {
		const { found, addressProblems } = findProblems();
		const here: Record<string, string | undefined> =
			step === 1 ? { name: found.name, category: found.category, phone: found.phone } : { ...addressProblems, pin: found.pin };
		setErrors(step === 1 ? here : { pin: found.pin });
		if (step === 2) setAddressErrors(addressProblems);
		if (validation.report(here)) setStep(step + 1);
	};

	const handleSave = async () => {
		const phoneDigits = form.phone.replace(/\D/g, "");
		const prepTime = Number(form.prepTimeMinutes);
		const { found, addressProblems } = findProblems();
		setErrors(found);
		setAddressErrors(addressProblems);
		const all = { ...found, ...addressProblems };
		if (!validation.report(all)) {
			// Se abre donde está el primer dato que falta.
			showProblem(Object.keys(all).find((k) => (all as Record<string, string | undefined>)[k])!);
			return;
		}

		try {
			setLoading(true);

			// Logo y portada se revisan (tamaño y formato) ANTES de guardar nada: así un archivo inválido
			// no deja el negocio a medio guardar y el formulario se conserva para elegir otra imagen.
			for (const [uri, label] of [[logoUri, "el logo"], [coverUri, "la portada"]] as const) {
				const problem = uri ? await storage.checkImage(uri) : null;
				if (problem) {
					await endLoading();
					return validation.notice.show("error", `No se pudo usar ${label}: ${problem}`);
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
					location: pin ?? { lat: 0, lng: 0 },
					phone: phoneDigits,
					deliveryCost: parseAmount(form.deliveryCost) || 0,
					own_delivery_pricing: ownPricing,
					free_shipping_min: hasDelivery && freeOn ? parseAmount(freeMin) : null,
					prepTimeMinutes: prepTime,
					minOrder: parseAmount(form.minOrder),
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
					location: pin ?? { lat: 0, lng: 0 },
					phone: phoneDigits,
					deliveryCost: parseAmount(form.deliveryCost) || 0,
					own_delivery_pricing: ownPricing,
					free_shipping_min: hasDelivery && freeOn ? parseAmount(freeMin) : null,
					prepTimeMinutes: prepTime,
					minOrder: parseAmount(form.minOrder),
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
					return validation.notice.show("error", imgError instanceof ImageUploadError ? `${imgError.message} Lo demás sí se guardó.` : "No se guardaron las imágenes; lo demás sí.");
				}
			}

			await endLoading();
			snapshot.current = null;
			if (isEditing && !isTablet) setSection(null);
			showDialog({
				title: isEditing ? "Cambios guardados" : "¡Bienvenido a Coco!",
				message: isEditing
					? "La información se actualizó con éxito."
					: `${form.name} ha sido registrado. Ya puedes configurar tu catálogo.`,
				intent: "success",
				// Editando se queda en Información; al registrar por primera vez vuelve a la pantalla anterior.
				onConfirm: isEditing
					? undefined
					: () => {
							leaving.current = true;
							navigation.goBack();
						},
			});
		} catch (error: any) {
			console.error("Error al guardar negocio:", error);
			await endLoading();
			validation.notice.show("error", friendlyError(error, "No pudimos guardar los cambios. Inténtalo de nuevo."));
		} finally {
			setLoading(false);
		}
	};

	const [step, setStep] = useState(1);
	const [section, setSection] = useState<Section | null>(null);
	/** Lo que había al abrir una sección: salir sin guardar lo devuelve. */
	const snapshot = useRef<(() => void) | null>(null);
	const leaving = useRef(false);
	const twoPanes = isEditing && isTablet;
	const shownSection: Section | null = twoPanes ? (section ?? "basics") : section;
	/** Hay a dónde regresar sin salir de la pantalla. */
	const inner = !twoPanes && (section !== null || (!isEditing && step > 1));

	const openSection = (next: Section) => {
		if (isEditing && !isTablet) {
			const before = { form, addressParts, pin, ownPricing, freeOn, freeMin, modes, places, slotMinutes, capacity, pickedVehicles, logoUri, coverUri, removeLogo, removeCover, pickedGroup };
			snapshot.current = () => {
				setForm(before.form);
				setAddressParts(before.addressParts);
				setPin(before.pin);
				setOwnPricing(before.ownPricing);
				setFreeOn(before.freeOn);
				setFreeMin(before.freeMin);
				setModes(before.modes);
				setPlaces(before.places);
				setSlotMinutes(before.slotMinutes);
				setCapacity(before.capacity);
				setPickedVehicles(before.pickedVehicles);
				setLogoUri(before.logoUri);
				setCoverUri(before.coverUri);
				setRemoveLogo(before.removeLogo);
				setRemoveCover(before.removeCover);
				setPickedGroup(before.pickedGroup);
				setErrors({});
				setAddressErrors({});
			};
		}
		setSection(next);
	};
	const goBackInside = () => {
		if (!section) return setStep((n) => n - 1);
		snapshot.current?.();
		snapshot.current = null;
		setSection(null);
	};
	useEffect(() => {
		navigation.setOptions?.({ gestureEnabled: !inner });
		return navigation.addListener("beforeRemove", (e: any) => {
			if (!inner || leaving.current || !["GO_BACK", "POP"].includes(e.data.action.type)) return;
			e.preventDefault();
			goBackInside();
		});
	});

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

	const examples = examplesFor(form.category);
	const vehicleSummary = vehicles.length === vehicleOptions.length ? "Todos" : countOf(vehicles.length, "vehículo", "vehículos");
	const categoryLabel = categoryGroups.flatMap((g) => g.categories).find((c) => c.id === form.category)?.label;
	const hasPhotos = !!(shownLogo || shownCover || form.description.trim());
	const streetLine = formatAddress(addressParts);
	const row = (key: Section, label: string, hint: string, value: string, set = true): Setting => ({
		key,
		label,
		hint,
		value,
		set,
		active: twoPanes && shownSection === key,
		onPress: () => openSection(key),
	});
	const photosRow = row("photos", "Fotos y reseña", "Portada, logo y qué vendes", hasPhotos ? "Agregadas" : "Sin agregar", hasPhotos);
	const ordersRow = hasProducts && row("orders", "Pedidos", "Mínimo y preparación", `${parseAmount(form.minOrder) > 0 ? `$${form.minOrder}` : "Sin mínimo"} · ${form.prepTimeMinutes} min`);
	const shippingRows = hasDelivery
		? [
				row("fees", "Tarifas de envío", "", ownPricing ? "Las mías" : "Las de Coco"),
				row("free", "Envío gratis", "", freeOn ? `Desde $${freeMin}` : "No", freeOn),
				row("vehicles", "Vehículos", "", vehicleSummary),
			]
		: [];

	const basics = (
		<>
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
	<FieldError flush message={errors.category} />
				<InputField flush
					label="Nombre comercial"
					maxLength={80}
					placeholder={`Ej. ${examples.business}`}
					value={form.name}
					onChangeText={(text) => handleInputChange("name", text)}
					error={errors.name}
					editable={!loading}
					showLabel={true}
					{...keys.next(0)}
				/>

				<InputField flush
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
		</>
	);
	const addressBlock = (
		<>
				{!business?.addressParts && !!business?.address && (
					<Text style={[styles.hint, { color: subTextColor }]}>
						Dirección actual: {business.address}. Complétala con los campos de abajo.
					</Text>
				)}
				<AddressFields
					value={addressParts}
					onChange={(v) => {
						// Otra zona (retocar calle, número o referencias no cuenta): el punto marcado ya no vale.
						if ([v.state, v.municipality, v.locality, v.postalCode].join("|") !== [addressParts.state, addressParts.municipality, addressParts.locality, addressParts.postalCode].join("|")) setPin(null);
						setAddressParts(v);
						setAddressErrors({});
					}}
					errors={addressErrors}
					editable={!loading}
					singleColumn
				/>
				{PinField && <PinField value={pin} parts={addressParts} onChange={(v) => { setPin(v); clearError("pin"); }} />}
				{PinField && <FieldError flush message={errors.pin} />}
		</>
	);
	const modesBlock = (
		<View>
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
							<FormSubsection title="Cómo entregas tus productos" style={{ marginTop: 22, marginBottom: 8 }} />
							<View style={styles.chipWrapper}>
								{(["delivery", "pickup"] as FulfillmentMode[]).map((m) =>
									chip(FULFILLMENT_LABELS[m], modes.includes(m), () => {
										setModes((prev) => toggle(prev, m));
										clearError("modes");
									}),
								)}
							</View>
							<FieldError flush message={errors.modes} />
						</>
					)}
					{hasService && (
						<>
							<FormSubsection title="Dónde atiendes" style={{ marginTop: 22, marginBottom: 8 }} />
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
							<FieldError flush message={errors.places} />
							<FormSubsection title="Cada cuánto puede empezar una cita" style={{ marginTop: 22, marginBottom: 8 }} />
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
		</View>
	);
	const sections: Record<Section, { title: string; content: React.ReactNode }> = {
		basics: { title: "Datos básicos", content: basics },
		photos: {
			title: "Fotos y reseña",
			content: (
				<>
				<View>
				<FieldLabel>Portada y logo</FieldLabel>
				<TouchableOpacity
					style={[
						styles.cover,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() => setImageSheet("cover")}
					disabled={loading}
					activeOpacity={0.8}
					accessibilityRole="button"
					accessibilityLabel="Opciones de la portada"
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
				</View>
				<TouchableOpacity
					style={[
						styles.logo,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() => setImageSheet("logo")}
					disabled={loading}
					activeOpacity={0.8}
					accessibilityRole="button"
					accessibilityLabel="Opciones del logo"
				>
					<BusinessImage kind="logo" uri={shownLogo} style={styles.logoImage} />
				</TouchableOpacity>

				<InputField flush
					label="¿Qué vendes? (Breve reseña)"
					maxLength={500}
					placeholder={`Ej. ${examples.about}`}
					value={form.description}
					onChangeText={(text) =>
						handleInputChange("description", text)
					}
					{...keys.field(1)} multiline
					editable={!loading}
					showLabel={true}
				/>

				</>
			),
		},
		address: { title: "Dirección y mapa", content: addressBlock },
		modes: { title: "Entregas y citas", content: modesBlock },
		orders: {
			title: "Pedidos",
			content: (
				<>
				<InputField money flush
					label="Pedido mínimo (MXN, 0 = sin mínimo)"
					placeholder="0"
					value={form.minOrder}
					maxLength={7}
					error={errors.minOrder}
					onChangeText={(text) => handleInputChange("minOrder", text)}
					editable={!loading}
					showLabel={true}
					{...keys.next(5)}
				/>

				<InputField flush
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
				</>
			),
		},
		fees: {
			title: "Tarifas de envío",
			content: (
				<>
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
								<InputField money flush
									label="Costo de envío en tu zona (MXN)"
									placeholder="0.00"
									value={form.deliveryCost}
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
										onPress={() => navigation.navigate("BusinessCoverage", { business, sub: true })}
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
				</>
			),
		},
		free: {
			title: "Envío gratis",
			content: (
				<>
						<View style={styles.chipWrapper}>
							{chip("Sin envío gratis", !freeOn, () => setFreeOn(false))}
							{chip("Envío gratis desde un monto", freeOn, () => setFreeOn(true))}
						</View>
						{freeOn && (
							<>
								<InputField money flush
									label="Subtotal mínimo para envío gratis (MXN, 0 = siempre)"
									placeholder="200"
									value={freeMin}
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
				</>
			),
		},
		vehicles: {
			title: "Vehículos para tus entregas",
			content: (
				<View>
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
							<FieldError flush message={errors.vehicles} />
							<Text style={[styles.hint, { color: subTextColor }]}>
								Solo repartidores con alguno de estos vehículos activos reciben tus pedidos.
							</Text>
				</View>
			),
		},
	};

	const editList = (
		<>
			<SettingList
				title="Tu negocio"
				items={[
					row("basics", "Datos básicos", categoryLabel ?? "", form.name),
					photosRow,
					row("address", "Dirección y mapa", "", streetLine || "Sin agregar", !!streetLine),
				]}
			/>
			<SettingList
				title="Cómo atiendes"
				items={[
					row("modes", "Entregas y citas", "", modes.map((m) => FULFILLMENT_LABELS[m]).join(", ")),
					...(ordersRow ? [ordersRow] : []),
					...(isEditing ? [{ key: "deposit", label: "Apartado y anticipos", hint: "Lo que cobras por adelantado", onPress: () => navigation.navigate("DepositSettings", { businessId: business.id }) }] : []),
				]}
			/>
			<SettingList title="Envío" items={shippingRows} />
			{isEditing && business.status !== "suspended" && (
				<SecondaryButton title={isInactive ? "Reactivar negocio" : "Desactivar negocio"} onPress={handleToggleActive} disabled={loading} style={styles.toggleActive} />
			)}
		</>
	);

	const STEP_TITLES = ["Tu negocio", "Dónde estás", "Cómo atiendes"];
	const stepContent =
		step === 1 ? (
			basics
		) : step === 2 ? (
			addressBlock
		) : (
			<FormColumns>
				<FormBlock>{modesBlock}</FormBlock>
				<FormBlock side="right">
					<SettingList title="Opcional: puedes cambiarlo después" items={[photosRow, ...(ordersRow ? [ordersRow] : []), ...shippingRows]} />
				</FormBlock>
			</FormColumns>
		);

	const title = shownSection && !twoPanes ? sections[shownSection].title : isEditing ? "Información" : STEP_TITLES[step - 1];
	const subtitle = isEditing ? business.name : section ? "Opcional" : `Paso ${step} de 3`;
	const wide = twoPanes || (!isEditing && !section && step === 3);

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={title}
				subtitle={subtitle}
				onBack={() => (inner ? goBackInside() : navigation.goBack())}
				fontSizeTitle={FontSize.xl}
			/>
			{!isEditing && !section && (
				<View style={styles.steps} accessibilityLabel={`Paso ${step} de 3`}>
					{STEP_TITLES.map((name, i) => (
						<View key={name} style={[styles.stepBar, { backgroundColor: i < step ? colors.businessBg : borderColor }]} />
					))}
				</View>
			)}

			<FormScrollView
				// Cada paso o sección empieza arriba.
				key={twoPanes ? "edit" : (section ?? `step-${step}`)}
				ref={validation.scrollRef as any}
				style={{ flex: 1 }}
				contentContainerStyle={[styles.scrollContent, !wide && styles.narrow]}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				{twoPanes ? (
					<View style={styles.panes}>
						<View style={styles.pane}>{editList}</View>
						<View style={styles.pane}>
							<FormSection title={sections[shownSection!].title} />
							{sections[shownSection!].content}
						</View>
					</View>
				) : section ? (
					<View style={styles.stack}>{sections[section].content}</View>
				) : isEditing ? (
					editList
				) : (
					<View style={styles.stack}>{stepContent}</View>
				)}
			</FormScrollView>

			{/* La lista de edición no guarda nada: cada sección trae su botón. */}
			{(!isEditing || twoPanes || !!section) && (
				<StickyFooter notice={validation.notice} style={[styles.footer, { borderTopColor: borderColor, backgroundColor: colors.backgroundLight, paddingBottom: insets.bottom + Spacing.sm }]}>
					<View style={styles.footerRow}>
						{!isEditing && !section && step > 1 && <SecondaryButton title="Atrás" onPress={goBackInside} disabled={loading} style={styles.footerButton} />}
						<View style={styles.footerButton}>
							<PrimaryButton
								title={isEditing ? "Guardar" : section ? "Listo" : step < 3 ? "Continuar" : "Registrar"}
								onPress={isEditing ? handleSave : section ? goBackInside : step < 3 ? nextStep : handleSave}
								loading={loading}
							/>
						</View>
					</View>
				</StickyFooter>
			)}
			<AnimatedModal visible={!!imageSheet} onRequestClose={() => setImageSheet(null)} variant="sheet">
				{imageSheet && (
					<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
						<FormSection title={imageSheet === "logo" ? "Logo" : "Portada"} />
						<View style={styles.sheetButtons}>
							{!!(imageSheet === "logo" ? shownLogo : shownCover) && (
								<View style={styles.sheetButton}>
									<SecondaryButton title="Quitar foto" onPress={() => removeImage(imageSheet)} />
								</View>
							)}
							<View style={styles.sheetButton}>
								<PrimaryButton
									title={(imageSheet === "logo" ? shownLogo : shownCover) ? "Cambiar foto" : "Elegir foto"}
									onPress={() => pickImage(imageSheet)}
								/>
							</View>
						</View>
					</View>
				)}
			</AnimatedModal>
			<CocoLoader overlay visible={loading} color={colors.businessBg} label={isEditing ? "Guardando cambios…" : "Registrando tu negocio…"} />
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	inlineError: { fontSize: FontSize.sm, marginLeft: 4, marginTop: 4 },
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	narrow: { width: "100%", maxWidth: 640, alignSelf: "center" },
	stack: { gap: Spacing.xs, paddingTop: Spacing.sm },
	panes: { flexDirection: "row", gap: Spacing.lg, alignItems: "flex-start" },
	pane: { flex: 1, gap: Spacing.xs },
	steps: { flexDirection: "row", gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
	stepBar: { flex: 1, height: 5, borderRadius: 3 },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	footerRow: { flexDirection: "row", gap: Spacing.sm, justifyContent: "center" },
	footerButton: { flex: 1, maxWidth: 320 },
	toggleActive: { marginTop: Spacing.lg },
	// Ayuda de un campo: pegada a él, más chica y con aire.
	hint: { fontSize: FontSize.sm, lineHeight: 19, marginTop: 6 },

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
		alignSelf: "flex-start",
		marginTop: -36,
		marginLeft: 16,
		width: 80,
		height: 80,
		borderRadius: 40,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	logoImage: { width: "100%", height: "100%", borderRadius: 40 },
	sheet: { padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	sheetButtons: { flexDirection: "row", gap: Spacing.sm },
	sheetButton: { flex: 1 },
	customChipText: {
		fontSize: 14,
	},
});
