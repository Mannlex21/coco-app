import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { useToast } from "@coco/shared/providers/ToastContext";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";
import { countOf } from "@coco/shared/utils/plural";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useEffect, useRef, useState } from "react";
import { friendlyError } from "@coco/shared/utils/friendlyError";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	ActivityIndicator,
	ScrollView,
	StyleSheet,
	View,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { ImageUploadError } from "@coco/shared/infrastructure/supabase/imageRules";
import { useModifiersGroup, useProduct } from "@coco/shared/hooks/supabase";
import type { Product } from "@coco/shared/core/entities";
import {
	FontSize,
	BorderRadius,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	AnimatedModal,
	ScreenHeader,
	InputField,
	ToggleField,
	MultiSelectField,
	PrimaryButton,
	SheetActions,
	saveBarButtonStyle,
} from "@coco/shared/components";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { Ionicons } from "@expo/vector-icons";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
import {
	PRODUCT_TAGS,
	type PriceType,
	type ProductKind,
} from "@coco/shared/core/entities";
import * as ImagePicker from "expo-image-picker";
import { amountLabel, priceFactor, roundMoney, stockToSave } from "@coco/shared/core/productOptions";
import { ImageField } from "@/screens/Catalog/components/ImageField";
import { ExtraPhotosField, ProductOptionsFields } from "./components/ProductOptionsFields";
import { emptyOptions, formPrice, MAX_VARIANTS, optionsFromProduct, optionsProblem, priceUnitLabel, storedPrice, toOptionsInput, type VariantRow } from "./productOptionsForm";

type ProductErrors = Partial<Record<"name" | "duration" | "price" | "compareAt" | "options", string>>;

interface RouteParams {
	title?: string;
	productId?: string;
	/** Tipo con el que empieza un alta. */
	kind?: ProductKind;
	returnScreen: string;
	// Alta desde otro formulario (ej. una sección): al guardar se avisa y se vuelve.
	onCreated?: (product: Product) => void;
}

// "" -> null; si no es positivo (o 0 sin permitirlo) tambien null.
const toPositiveInt = (value: string, allowZero = false) => {
	const n = Number.parseInt(value, 10);
	return Number.isNaN(n) || n < (allowZero ? 0 : 1) ? null : n;
};

// Propiedades opcionales del producto: no salen en el formulario hasta que se activan
// desde el botón «Agregar propiedades» del encabezado.
type OptionalKey =
	| "stock"
	| "variants"
	| "modifiers"
	| "allowNote"
	| "tags"
	| "maxPerOrder"
	| "calories"
	| "compareAt"
	| "options";

const NO_OPTIONAL_PROPS: Record<OptionalKey, boolean> = {
	stock: false,
	variants: false,
	modifiers: false,
	allowNote: false,
	tags: false,
	maxPerOrder: false,
	calories: false,
	compareAt: false,
	options: false,
};

interface OptionalProp {
	key: OptionalKey;
	label: string;
	/** Solo tiene sentido para productos (un servicio no lleva inventario, variantes, notas, etc.). */
	productOnly?: boolean;
}

const OPTIONAL_PROPS: OptionalProp[] = [
	{ key: "stock", label: "Inventario", productOnly: true },
	{ key: "variants", label: "Variantes", productOnly: true },
	{ key: "modifiers", label: "Modificadores" },
	{ key: "allowNote", label: "Notas del cliente", productOnly: true },
	{ key: "tags", label: "Etiquetas", productOnly: true },
	{ key: "maxPerOrder", label: "Cantidad máxima por pedido" },
	{ key: "calories", label: "Calorías", productOnly: true },
	{ key: "compareAt", label: "Precio anterior" },
	{ key: "options", label: "Venta, mayoreo y encargos", productOnly: true },
];

export const ProductForm = () => {
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const insets = useSafeAreaInsets();
	const {
		title,
		productId,
		onCreated,
		kind: initialKind = "product",
		returnScreen = "",
	} = (route.params as RouteParams) || {};
	// Tras el alta guarda el id creado: los siguientes «Guardar» actualizan el mismo producto.
	const [currentProductId, setCurrentProductId] = useState(productId);
	// Quien no tiene "Cambiar precios" puede crear productos (precio inicial) pero no cambiar el de uno existente.
	const canEditPrices = usePermission("prices_edit") || !currentProductId;
	const [errors, setErrors] = useState<ProductErrors>({});
	const clearError = (key: keyof ProductErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const { saveProduct, getProductById, loadings } = useProduct();
	const activeBusiness = useAppStore((s) => s.activeBusiness);
	const { modifierGroups, refetch: fetchModifierGroups } =
		useModifiersGroup();

	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [loading, setLoading] = useState(false);
	const [options, setOptions] = useState(emptyOptions);
	// Inventario al abrir el formulario: por id de variante, y "" para el del producto.
	const loadedStock = useRef(new Map<string, number | null>());
	// Un producto sin sección es un borrador: los clientes no lo ven.
	const [inSections, setInSections] = useState(!!productId ? true : false);
	// Propiedades opcionales activadas (solo duran mientras el formulario está abierto).
	const [activeProps, setActiveProps] = useState<Record<OptionalKey, boolean>>(NO_OPTIONAL_PROPS);
	const [propsSheetOpen, setPropsSheetOpen] = useState(false);
	const [propsDraft, setPropsDraft] = useState<Record<OptionalKey, boolean>>(NO_OPTIONAL_PROPS);

	const choice = (label: string, active: boolean, onPress: () => void) => (
		<TouchableOpacity
			key={label}
			style={[
				styles.choice,
				{ borderColor, backgroundColor: colors.surfaceLight },
				active && {
					backgroundColor: colors.businessBg,
					borderColor: colors.businessBg,
				},
			]}
			onPress={onPress}
			disabled={loadings.save}
			activeOpacity={0.7}
		>
			<Text
				 style={{
						color: active ? colors.textOnPrimary : subTextColor,
					}}
			>
				{label}
			</Text>
		</TouchableOpacity>
	);

	const [formData, setFormData] = useState({
		name: "",
		description: "",
		price: "",
		imageUrl: "",
		showImage: true,
		allowNote: false,
		isAvailable: true,
		compareAtPrice: "",
		maxPerOrder: "",
		stock: "",
		calories: "",
		kind: initialKind,
		priceType: "fixed" as PriceType,
		durationMinutes: "",
		tags: [] as string[],
		selectedModifierGroups: [] as string[],
	});

	useEffect(() => {
		loadData();
	}, []);

	const loadData = async () => {
		setLoading(true);
		try {
			await fetchModifierGroups("");

			if (currentProductId) {
				// Recién leído, para mostrar el inventario de ahora; sin red, la copia del catálogo.
				const currentProduct = await getProductById(currentProductId, true).catch(() => getProductById(currentProductId));

				if (currentProduct) {
					const nextOptions = optionsFromProduct(currentProduct);
					loadedStock.current = new Map([["", currentProduct.stock], ...currentProduct.variants.map((v) => [v.id, v.stock] as const)]);
					setFormData({
						name: currentProduct.name,
						description: currentProduct.description || "",
						price: formPrice(currentProduct.price, currentProduct.saleUnit, currentProduct.unitStep),
						imageUrl: currentProduct.imageUrl || "",
						showImage: currentProduct.showImage,
						allowNote: currentProduct.allowNote,
						isAvailable: currentProduct.isAvailable,
						compareAtPrice: formPrice(currentProduct.compareAtPrice, currentProduct.saleUnit, currentProduct.unitStep),
						maxPerOrder:
							currentProduct.maxPerOrder?.toString() || "",
						stock: currentProduct.stock?.toString() || "",
						calories: currentProduct.calories?.toString() || "",
						kind: currentProduct.kind,
						priceType: currentProduct.priceType,
						durationMinutes:
							currentProduct.durationMinutes?.toString() || "",
						tags: currentProduct.tags || [],
						selectedModifierGroups:
							currentProduct.modifierGroupIds || [],
					});
					setOptions(nextOptions);
					setInSections(currentProduct.sectionIds.length > 0);
					// Las propiedades que ya tienen datos quedan activadas.
					setActiveProps({
						stock: currentProduct.stock != null,
						variants: nextOptions.variants.length > 0,
						modifiers: currentProduct.modifierGroupIds.length > 0,
						allowNote: currentProduct.allowNote,
						tags: currentProduct.tags.length > 0,
						maxPerOrder: currentProduct.maxPerOrder != null,
						calories: currentProduct.calories != null,
						compareAt: currentProduct.compareAtPrice != null,
						options:
							nextOptions.saleUnit !== "piece" ||
							nextOptions.tiers.length > 0 ||
							nextOptions.leadTimeHours !== "" ||
							nextOptions.asksFile,
					});
				}
			}
		} catch (error) {
			console.error(error);
		} finally {
			setLoading(false);
		}
	};

	const handleRemoveModifierGroup = (id: string) => {
		setFormData((prev) => ({
			...prev,
			selectedModifierGroups: prev.selectedModifierGroups.filter(
				(groupId) => groupId !== id,
			),
		}));
	};

	const addGroups = () =>
		navigation.navigate("AddItem", {
			title: "Agregar grupo de modificadores",
			noun: "grupo de modificadores",
			existing: {
				name: "ModifierGroupPicker",
				params: {
					alreadySelectedGroups: formData.selectedModifierGroups,
					onSelect: (ids: string[]) =>
						setFormData((prev) => ({ ...prev, selectedModifierGroups: ids })),
				},
			},
			create: {
				name: "ModifierGroupForm",
				params: {
					title: "Nuevo Grupo de Modificadores",
					onCreated: (group: { id: string }) => {
						setFormData((prev) => ({
							...prev,
							selectedModifierGroups: [
								...prev.selectedModifierGroups.filter((g) => g !== group.id),
								group.id,
							],
						}));
						fetchModifierGroups("");
					},
				},
			},
		});

	const orderGroups = () =>
		navigation.navigate("LinkedOrder", {
			title: "Ordenar grupos",
			hint: "Mantén presionado y arrastra. El orden se guarda al pulsar «Guardar» en el producto.",
			items: formData.selectedModifierGroups.map((id) => {
				const group = modifierGroups.find((g) => g.id === id);
				return { id, title: group?.internalName || group?.name || "Grupo" };
			}),
			onChange: (ids: string[]) =>
				setFormData((prev) => ({ ...prev, selectedModifierGroups: ids })),
		});

	// Por peso o medida: en qué cantidad va el precio, y que inventario y máximo se cuentan en porciones.
	const unit = formData.kind === "product" ? options.saleUnit : "piece";
	const unitStep = Number(options.unitStep) || 0;
	const priceUnit = priceUnitLabel(unit, unitStep);
	const portions = unit === "piece" ? "" : ` (porciones de ${amountLabel(unit, unitStep)})`;
	const perUnit = priceFactor(unit, unitStep) !== 1;

	const addVariant = () =>
		navigation.navigate("VariantForm", {
			priceUnit,
			onVariantSaved: (variant: VariantRow) =>
				setOptions((prev) => ({
					...prev,
					variants: [
						...prev.variants,
						{ ...variant, id: variant.id ?? `tmp-${Date.now()}-${prev.variants.length}` },
					],
				})),
		});

	const editVariant = (id: string) => {
		const variant = options.variants.find((v) => v.id === id);
		if (!variant) return;
		navigation.navigate("VariantForm", {
			variant,
			priceUnit,
			onVariantSaved: (next: VariantRow) =>
				setOptions((prev) => ({
					...prev,
					variants: prev.variants.map((v) => (v.id === id ? { ...next, id } : v)),
				})),
		});
	};

	const removeVariant = (id: string) =>
		setOptions((prev) => ({
			...prev,
			variants: prev.variants.filter((v) => v.id !== id),
		}));

	const orderVariants = () =>
		navigation.navigate("LinkedOrder", {
			title: "Ordenar variantes",
			hint: "Mantén presionado y arrastra. El orden se guarda al pulsar «Guardar» en el producto.",
			items: options.variants.map((v) => ({
				id: v.id!,
				title: v.name,
				subtitle: v.price !== "" ? `MXN$${parseAmount(v.price).toFixed(2)}` : "Precio del producto",
				imageUrl: v.imageUrl,
			})),
			onChange: (ids: string[]) =>
				setOptions((prev) => ({
					...prev,
					variants: ids
						.map((id) => prev.variants.find((v) => v.id === id))
						.filter((v): v is VariantRow => !!v),
				})),
		});

	const handleSave = async () => {
		const isService = formData.kind === "service";
		const duration = Number.parseInt(formData.durationMinutes, 10);
		const price = parseAmount(formData.price) || 0;
		const compareAtPrice = formData.compareAtPrice.trim()
			? parseAmount(formData.compareAtPrice)
			: null;
		const found: ProductErrors = {};
		if (!formData.name.trim()) found.name = isService ? "Escribe el nombre del servicio" : "Escribe el nombre del producto";
		if (isService && !(duration >= 5 && duration <= 1440)) {
			found.duration = "Indica la duración (5 a 1440 min)";
		}
		if (formData.price.trim() && !(parseAmount(formData.price) >= 0)) found.price = "Escribe un precio válido";
		// Vacío no es cero: sin esto un olvido deja el producto gratis. Si cada variante trae precio, no hace falta.
		const variantsPriced = !isService && options.variants.length > 0 && options.variants.every((v) => v.price !== "");
		if (!formData.price.trim() && !variantsPriced) found.price = "Escribe el precio (0 si es gratis)";
		if (compareAtPrice !== null && !(compareAtPrice > price)) {
			found.compareAt = "Debe ser mayor que el precio actual";
		}
		const problem = isService ? null : optionsProblem(options, price);
		if (problem) found.options = problem;
		setErrors(found);
		if (!validation.report(found)) return;

		try {
			const input = toOptionsInput(options, isService);
			const toStored = (text: string) => storedPrice(text, input.saleUnit, input.unitStep);
			const saved = await saveProduct(currentProductId, {
				name: formData.name.trim(),
				description: formData.description.trim(),
				price: toStored(formData.price) || 0,
				imageUrl: formData.showImage ? formData.imageUrl : "",
				showImage: formData.showImage,
				allowNote: formData.allowNote,
				isAvailable: formData.isAvailable,
				compareAtPrice: compareAtPrice === null ? null : toStored(formData.compareAtPrice),
				maxPerOrder: toPositiveInt(formData.maxPerOrder),
				stock: isService ? null : stockToSave(toPositiveInt(formData.stock, true), loadedStock.current.get("")),
				calories: toPositiveInt(formData.calories, true),
				kind: formData.kind,
				priceType: formData.priceType,
				durationMinutes: isService ? duration : null,
				tags: formData.tags,
				modifierGroupIds: formData.selectedModifierGroups,
				options: {
					...input,
					variants: input.variants.map((v) => (v.id ? { ...v, stock: stockToSave(v.stock ?? null, loadedStock.current.get(v.id)) } : v)),
				},
			}, setCurrentProductId);
			setCurrentProductId(saved.id);
			if (onCreated && !currentProductId) {
				const created = await getProductById(saved.id);
				if (created) onCreated(created);
			}
			showToast(
				inSections
					? `${isService ? "Servicio" : "Producto"} guardado`
					: `${isService ? "Servicio" : "Producto"} guardado como borrador. Agrégalo a una sección para que los clientes lo vean.`,
			);
			navigation.goBack();
		} catch (error) {
			console.error(error);
			// La foto no subió: el producto no se guardó y el formulario conserva lo escrito para reintentar.
			const imageError = error instanceof ImageUploadError;
			validation.notice.show("error", imageError ? `No se pudo subir la foto: ${error.message}` : friendlyError(error, `No pudimos guardar el ${isService ? "servicio" : "producto"} en este momento.`));
		}
	};

	const isService = formData.kind === "service";
	const noun = isService ? "servicio" : "producto";

	const isActive = (key: OptionalKey) => !!activeProps[key];

	const hasPropData = (key: OptionalKey): boolean => {
		switch (key) {
			case "stock": return formData.stock !== "";
			case "variants": return options.variants.length > 0;
			case "modifiers": return formData.selectedModifierGroups.length > 0;
			case "allowNote": return formData.allowNote;
			case "tags": return formData.tags.length > 0;
			case "maxPerOrder": return formData.maxPerOrder !== "";
			case "calories": return formData.calories !== "";
			case "compareAt": return formData.compareAtPrice !== "";
			case "options": return options.saleUnit !== "piece" || options.tiers.length > 0 || options.leadTimeHours !== "" || options.asksFile;
		}
	};

	// Con el permiso retirado se sigue viendo en los ya marcados, para poder quitarlo.
	const showAlcohol = formData.kind === "product" && (!!activeBusiness?.alcoholAllowed || options.isAlcohol);

	// Desactivar una propiedad la deja vacía/apagada (no borra el producto).
	const clearProp = (key: OptionalKey) => {
		switch (key) {
			case "stock": setFormData((p) => ({ ...p, stock: "" })); break;
			case "variants": setOptions((p) => ({ ...p, variants: [] })); break;
			case "modifiers": setFormData((p) => ({ ...p, selectedModifierGroups: [] })); break;
			case "allowNote": setFormData((p) => ({ ...p, allowNote: false })); break;
			case "tags": setFormData((p) => ({ ...p, tags: [] })); break;
			case "maxPerOrder": setFormData((p) => ({ ...p, maxPerOrder: "" })); break;
			case "calories": setFormData((p) => ({ ...p, calories: "" })); break;
			case "compareAt": setFormData((p) => ({ ...p, compareAtPrice: "" })); break;
			case "options": setOptions((p) => ({ ...p, saleUnit: "piece", unitStep: "1", tiers: [], leadTimeHours: "", asksFile: false, attachmentLabel: "", attachmentRequired: true, attachmentCount: "manual" })); break;
		}
	};

	// Solo las propiedades que aplican a este tipo (producto o servicio).
	const optionalProps = OPTIONAL_PROPS.filter((p) => !isService || !p.productOnly).map((p) => ({
		...p,
		label: p.key === "maxPerOrder" && isService ? "Máximo por cita" : p.label,
	}));

	const openPropsSheet = () => {
		setPropsDraft(activeProps);
		setPropsSheetOpen(true);
	};

	const toggleProp = (key: OptionalKey) => setPropsDraft((d) => ({ ...d, [key]: !d[key] }));

	const applyProps = () => {
		// Las que se apagan teniendo datos piden confirmación y luego se vacían.
		const turnedOff = optionalProps.filter(
			(p) => activeProps[p.key] && !propsDraft[p.key] && hasPropData(p.key),
		);
		const commit = () => {
			turnedOff.forEach((p) => clearProp(p.key));
			setActiveProps(propsDraft);
			setPropsSheetOpen(false);
		};
		if (turnedOff.length === 0) {
			commit();
			return;
		}
		showDialog({
			title: "Quitar propiedades",
			message: `Al desactivar ${turnedOff.map((p) => p.label).join(", ")} se quitará la información que ya tiene. El ${noun} no se borra.`,
			type: "options",
			intent: "warning",
			confirmText: "Quitar y desactivar",
			cancelText: "Cancelar",
			onConfirm: commit,
		});
	};

	const optionalBlockWeight =
		(isActive("maxPerOrder") ? 1 : 0) +
		(isActive("stock") && formData.kind === "product" && options.variants.length === 0 ? 1 : 0) +
		(isActive("calories") && !isService ? 1 : 0) +
		(isActive("allowNote") && formData.kind === "product" ? 1.4 : 0);

	if (loading) {
		return (
			<View style={[styles.centered, { backgroundColor: bgApp }]}>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		);
	}

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={title || `Formulario de ${noun}`}
				fontSizeTitle={FontSize.xl}
				onBack={() => navigation.goBack()}
				rightActions={
					<TouchableOpacity
						style={[styles.headerButton, { backgroundColor: colors.inputBg }]}
						onPress={openPropsSheet}
						disabled={loadings.save}
						accessibilityRole="button"
						accessibilityLabel="Agregar propiedades"
						hitSlop={8}
					>
						<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				}
			/>

			<FormScrollView
				ref={validation.scrollRef as any}
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				<FormColumns>
				<FormBlock title="Datos básicos" weight={0.9}>
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label={isService ? "Nombre del servicio" : "Nombre del artículo"}
						maxLength={100}
						placeholder={isService ? "Ej. Corte de cabello" : "Ej. Hamburguesa Doble Queso"}
						value={formData.name}
						onChangeText={(val) => {
							setFormData({ ...formData, name: val });
							clearError("name");
						}}
						error={errors.name}
						editable={!loadings.save}
						{...keys.next(0)}
					/>
				</View>
				</FormBlock>

				<FormBlock title="Imágenes" weight={formData.showImage ? 3.9 : 1}>
				<SegmentedChoice
					label="Mostrar imagen"
					value={formData.showImage ? "yes" : "no"}
					options={[
						{ value: "yes", label: "Sí", icon: "image-outline" },
						{ value: "no", label: "No", icon: "eye-off-outline" },
					]}
					onChange={(v) => setFormData({ ...formData, showImage: v === "yes", imageUrl: v === "yes" ? formData.imageUrl : "" })}
					disabled={loadings.save}
					hint={formData.showImage ? undefined : `Este ${noun} se mostrará a los clientes sin imagen.`}
				/>

				{formData.showImage && (
					<>
						<ImageField
							label={`Imagen del ${noun}`}
							uri={formData.imageUrl}
							disabled={loadings.save}
							onPick={(imageUrl) => setFormData({ ...formData, imageUrl })}
							onRemove={() => setFormData({ ...formData, imageUrl: "" })}
						/>
						<ExtraPhotosField photos={options.extraImages} onChange={(extraImages) => setOptions({ ...options, extraImages })} disabled={loadings.save} />
					</>
				)}
				</FormBlock>

				<FormBlock title="Precio" weight={formData.kind === "service" ? 3.5 : 2.6}>
				<FormGroupLabel style={{ marginHorizontal: 5, marginTop: 10, marginBottom: 8 }}>Tipo de precio</FormGroupLabel>
				<View style={styles.chips}>
					{choice("Precio fijo", formData.priceType === "fixed", () =>
						setFormData({ ...formData, priceType: "fixed" }),
					)}
					{choice(
						"Precio aproximado",
						formData.priceType === "estimated",
						() => setFormData({ ...formData, priceType: "estimated" }),
					)}
				</View>
				{formData.priceType === "estimated" && (
					<Text style={[styles.hint, { color: subTextColor }]}>
						El cliente verá el precio como aproximado y tú fijas el monto final al
						terminar el servicio.
					</Text>
				)}

				<View ref={validation.field("price")} collapsable={false}>
					<InputField money
						label={
							formData.priceType === "estimated"
								? "Precio aproximado (MXN)"
								: priceUnit
									? `Precio por ${priceUnit} (MXN)`
									: "Precio (MXN)"
						}
						placeholder="0.00"
						value={formData.price}
						onChangeText={(val) => {
							setFormData({ ...formData, price: val });
							clearError("price");
						}}
						error={errors.price}
						hint={
							perUnit && formData.price.trim()
								? `Cada ${amountLabel(unit, unitStep)}: $${roundMoney(storedPrice(formData.price, unit, unitStep) || 0).toFixed(2)}`
								: undefined
						}
						editable={!loadings.save && canEditPrices}
						{...keys.next(1)}
					/>
				</View>

				{formData.kind === "service" && (
					<View ref={validation.field("duration")} collapsable={false}>
						<InputField
							label="Tiempo máximo de ejecución (minutos)"
							placeholder="Ej. 60"
							value={formData.durationMinutes}
							onChangeText={(val) => {
								setFormData({
									...formData,
									durationMinutes: val.replace(/\D/g, ""),
								});
								clearError("duration");
							}}
							maxLength={4}
							error={errors.duration}
							keyboardType="number-pad"
							editable={!loadings.save}
							{...keys.next(2)}
						/>
					</View>
				)}

				{isActive("compareAt") && (
				<View ref={validation.field("compareAt")} collapsable={false}>
					<InputField money
						label={perUnit ? `Precio anterior por ${priceUnit} (opcional)` : "Precio anterior (opcional)"}
						placeholder="Para mostrar el precio actual como oferta"
						value={formData.compareAtPrice}
						onChangeText={(val) => {
							setFormData({ ...formData, compareAtPrice: val });
							clearError("compareAt");
						}}
						error={errors.compareAt}
						editable={!loadings.save}
						{...keys.next(3)}
					/>
				</View>
				)}
				</FormBlock>

				<FormBlock title="Información" weight={1.5}>
				<InputField
					label="Descripción"
					maxLength={500}
					placeholder={isService ? "Qué incluye, cómo prepararse, etc." : "Ingredientes, porciones, etc..."}
					value={formData.description}
					onChangeText={(val) =>
						setFormData({ ...formData, description: val })
					}
					{...keys.field(4)} multiline
					editable={!loadings.save}
				/>
				</FormBlock>

				<FormBlock title="Estado" weight={showAlcohol ? 2 : 1}>
				<View style={[styles.divider]}>
					<ToggleField
						label="Disponibilidad"
						activeDescription={`Los clientes pueden ver este ${noun}`}
						inactiveDescription={isService ? "Servicio oculto" : "Producto oculto"}
						value={formData.isAvailable}
						onValueChange={(val) =>
							setFormData({ ...formData, isAvailable: val })
						}
						disabled={loadings.save}
					/>
				</View>
				{showAlcohol && (
					<View style={[styles.divider]}>
						<ToggleField
							label="Contiene alcohol"
							activeDescription="Solo se entrega a mayores de 18 años"
							inactiveDescription="No lleva alcohol"
							value={options.isAlcohol}
							onValueChange={(isAlcohol) => setOptions((p) => ({ ...p, isAlcohol }))}
							disabled={loadings.save}
						/>
					</View>
				)}
				</FormBlock>

				<FormBlock weight={formData.kind === "product" && isActive("options") ? 4.6 + options.tiers.length + (options.asksFile ? 3.2 : 0) : 0}>
				{formData.kind === "product" && isActive("options") && (
					<>
						<ProductOptionsFields
							value={options}
							onChange={(next) => {
								setOptions(next);
								clearError("options");
							}}
							disabled={loadings.save}
							canEditPrices={canEditPrices}
						/>
						<View ref={validation.field("options")} collapsable={false}>
							<FieldError flush message={errors.options} />
						</View>
					</>
				)}
				</FormBlock>

				<FormBlock weight={formData.kind === "product" && isActive("variants") ? 1.4 + 0.7 * options.variants.length : 0}>
				{formData.kind === "product" && isActive("variants") && (
					<>
						<LinkedItemsField
							label="Variantes del producto"
							emptyText="Sin variantes: el cliente pide este producto tal cual. Crea una para ofrecer opciones (talla, sabor, presentación…)."
							addLabel="Nueva variante"
							orderLabel="Organizar"
							items={options.variants.map((v) => ({
								id: v.id!,
								title: v.name,
								subtitle: v.price !== "" ? `MXN$${parseAmount(v.price).toFixed(2)}` : "Precio del producto",
								imageUrl: v.imageUrl,
							}))}
							disabled={loadings.save}
							addDisabled={options.variants.length >= MAX_VARIANTS}
							onAdd={addVariant}
							onOrder={orderVariants}
							onRemove={removeVariant}
							onPressItem={editVariant}
						/>
						{options.variants.length >= MAX_VARIANTS && (
							<Text style={[styles.hint, { color: subTextColor }]}>
								Máximo {MAX_VARIANTS} variantes por producto.
							</Text>
						)}
					</>
				)}
				</FormBlock>

				<FormBlock weight={isActive("modifiers") ? 1.4 + 0.7 * formData.selectedModifierGroups.length : 0}>
				{isActive("modifiers") && (
				<LinkedItemsField
					label="Grupos de modificadores"
					emptyText="Sin grupos: el cliente no verá opciones extra. Agrega uno existente o crea uno nuevo."
					addLabel="Agregar"
					items={formData.selectedModifierGroups.map((id) => {
						const group = modifierGroups.find((g) => g.id === id);
						return {
							id,
							title: group?.internalName || group?.name || "Grupo",
							subtitle: group
								? `${countOf(group.choices.length, "opción", "opciones")} • ${group.minSelectable === 0 ? "Opcional" : `Mínimo ${group.minSelectable}`}`
								: undefined,
						};
					})}
					disabled={loadings.save}
					onAdd={addGroups}
					onOrder={orderGroups}
					onRemove={handleRemoveModifierGroup}
				/>
				)}
				</FormBlock>

				<FormBlock weight={optionalBlockWeight}>
				{isActive("maxPerOrder") && (
				<InputField
					label={isService ? "Máximo por cita (opcional)" : `Máximo por pedido${portions || " (opcional)"}`}
					placeholder="Sin límite propio"
					value={formData.maxPerOrder}
					onChangeText={(val) =>
						setFormData({
							...formData,
							maxPerOrder: val.replace(/\D/g, ""),
						})
					}
					keyboardType="number-pad"
					maxLength={4}
					editable={!loadings.save}
					{...(isService ? keys.last(5, handleSave, loadings.save) : keys.next(5))}
				/>
				)}

				{isActive("stock") && formData.kind === "product" && options.variants.length === 0 && (
					<InputField
						label={`Inventario${portions || " (opcional)"}`}
						placeholder="Sin control de inventario"
						value={formData.stock}
						onChangeText={(val) =>
							setFormData({
								...formData,
								stock: val.replace(/\D/g, ""),
							})
						}
						keyboardType="number-pad"
						maxLength={6}
						editable={!loadings.save}
						{...keys.next(6)}
					/>
				)}

				{isActive("calories") && !isService && (
				<InputField
					label="Calorías (opcional)"
					placeholder="Ej. 650"
					value={formData.calories}
					onChangeText={(val) =>
						setFormData({
							...formData,
							calories: val.replace(/\D/g, ""),
						})
					}
					keyboardType="number-pad"
					maxLength={5}
					editable={!loadings.save}
					{...keys.last(7, handleSave, loadings.save)}
				/>
				)}

				{isActive("allowNote") && formData.kind === "product" && (
					<View style={[styles.divider]}>
						<ToggleField
							label="Instrucciones especiales"
							activeDescription="El cliente puede dejar una nota para este producto"
							inactiveDescription="Sin notas del cliente"
							value={formData.allowNote}
							onValueChange={(val) => setFormData({ ...formData, allowNote: val })}
							disabled={loadings.save}
						/>
					</View>
				)}
				</FormBlock>

				<FormBlock weight={isService || !isActive("tags") ? 0 : 1}>
				{!isService && isActive("tags") && (
				<MultiSelectField
					label="Etiquetas"
					title="Etiquetas del producto"
					placeholder="Sin etiquetas"
					options={PRODUCT_TAGS.map((t) => ({ value: t.value, label: t.label }))}
					values={formData.tags}
					onChange={(tags) => setFormData({ ...formData, tags })}
					disabled={loadings.save}
				/>
				)}
				</FormBlock>

				</FormColumns>
			</FormScrollView>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<PrimaryButton
					title={`Guardar cambios`}
					style={saveBarButtonStyle}
					onPress={handleSave}
					disabled={loadings.save}
					loading={loadings.save}
					marginBottom={
						Math.max(insets.bottom, Spacing.md)
					}
				/>
			</StickyFooter>

			<AnimatedModal visible={propsSheetOpen} onRequestClose={() => setPropsSheetOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.sheetTitle, { color: colors.textPrimaryLight }]}>
						Agregar propiedades
					</Text>
					<ScrollView style={styles.sheetBody} contentContainerStyle={styles.sheetBodyContent}>
						{optionalProps.map((p) => {
							const on = propsDraft[p.key];
							return (
								<OptionRow
									key={p.key}
									type="check"
									label={p.label}
									selected={on}
									onPress={() => toggleProp(p.key)}
								/>
							);
						})}
					</ScrollView>
					<SheetActions
						cancelTitle="Cancelar"
						onCancel={() => setPropsSheetOpen(false)}
						confirmTitle="Listo"
						onConfirm={applyProps}
					/>
				</View>
			</AnimatedModal>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	// Mismos márgenes que InputField para que el ritmo vertical sea uniforme.
	fieldLabel: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
		marginHorizontal: 5,
		marginTop: 10,
		marginBottom: 8,
	},
	hint: { fontSize: FontSize.xs, marginHorizontal: 5, marginBottom: 5 },
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginHorizontal: 5,
		marginBottom: 5,
	},
	choice: {
		paddingVertical: 8,
		paddingHorizontal: 16,
		borderRadius: 8,
		borderWidth: 1,
	},
	scrollContent: {
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.lg,
	},
	centered: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: Spacing.lg,
		marginTop: Spacing.xs,
	},
	tags: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: Spacing.sm,
		marginHorizontal: 5,
		marginBottom: 5,
	},
	tag: {
		paddingHorizontal: Spacing.md,
		paddingVertical: 6,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
	divider: {
		marginVertical: Spacing.xs,
	},
	bottomContainer: {
		padding: Spacing.md,
		borderTopWidth: 1,
	},
	headerButton: {
		width: 40,
		height: 40,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
	},
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	sheetTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
	sheetBody: { flexGrow: 0, flexShrink: 1 },
	sheetBodyContent: { gap: Spacing.sm },
	addProductBtn: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		borderStyle: "dashed",
		marginTop: Spacing.xs,
		gap: Spacing.xs,
	},
	addProductBtnText: {
		fontWeight: FontWeight.semibold,
		fontSize: FontSize.sm,
	},
	imageContainer: {
		width: "100%",
		height: 120,
		borderRadius: BorderRadius.md,
		borderWidth: 1.5,
		borderStyle: "dashed",
		justifyContent: "center",
		alignItems: "center",
		overflow: "hidden",
		marginTop: Spacing.xs,
	},
	image: {
		width: "100%",
		height: "100%",
	},
	imagePlaceholder: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
	},
	placeholderText: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
		marginLeft: Spacing.sm,
	},
	pureCssIcon: {
		width: 16,
		height: 16,
		justifyContent: "center",
		alignItems: "center",
	},
	iconVertical: {
		width: 2,
		height: 14,
		borderRadius: 1,
		position: "absolute",
	},
	iconHorizontal: {
		width: 14,
		height: 2,
		borderRadius: 1,
		position: "absolute",
	},
	// --- NUEVOS ESTILOS PARA LOS BOTONES ---
	actionButtonsContainer: {
		flexDirection: "row",
		position: "absolute",
		top: 12,
		right: 8,
		gap: 6, // Espaciado entre botones
	},
	actionBtn: {
		paddingVertical: 4,
		paddingHorizontal: 10,
		borderRadius: 6,
		borderWidth: StyleSheet.hairlineWidth,
	},
	actionBtnText: {
		fontSize: 12,
		fontWeight: "600",
	},
});
