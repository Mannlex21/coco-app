import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { AddItemSheet, type AddChoice } from "@/screens/Catalog/components/AddItemSheet";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { useToast } from "@coco/shared/providers/ToastContext";
import { Chip } from "@coco/shared/components/Chip";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { SettingList, SettingSheet, type Setting } from "@/components/SettingList";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { countOf } from "@coco/shared/utils/plural";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useEffect, useRef, useState } from "react";
import { friendlyError } from "@coco/shared/utils/friendlyError";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	ActivityIndicator,
	StyleSheet,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { ImageUploadError } from "@coco/shared/infrastructure/supabase/imageRules";
import { useModifiersGroup, useProduct } from "@coco/shared/hooks/supabase";
import type { Product } from "@coco/shared/core/entities";
import {
	FontSize,
	Spacing,
} from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	PrimaryButton,
	SecondaryButton,
	saveBarButtonStyle,
} from "@coco/shared/components";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
import {
	PRODUCT_TAGS,
	type PriceType,
	type ProductKind,
} from "@coco/shared/core/entities";
import { SALE_UNITS, amountLabel, priceFactor, roundMoney, stockToSave } from "@coco/shared/core/productOptions";
import { ImageField } from "@/screens/Catalog/components/ImageField";
import { ExtraPhotosField, ProductOptionsFields } from "./components/ProductOptionsFields";
import { emptyOptions, formPrice, MAX_VARIANTS, optionsFromProduct, optionsProblem, priceUnitLabel, recommendedOptions, storedPrice, toOptionsInput, type ProductOption, type VariantRow } from "./productOptionsForm";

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
	// La opción que se está editando en la hoja, y si en teléfono ya se abrieron todas.
	const [sheet, setSheet] = useState<ProductOption | null>(null);
	const [showAll, setShowAll] = useState(false);
	const isTablet = useIsTablet();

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

	const [adding, setAdding] = useState<AddChoice | null>(null);
	const addGroups = () =>
		setAdding({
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

	const orderGroups = (ids: string[]) => setFormData((prev) => ({ ...prev, selectedModifierGroups: ids }));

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

	const orderVariants = (ids: string[]) =>
		setOptions((prev) => ({
			...prev,
			variants: ids
				.map((id) => prev.variants.find((v) => v.id === id))
				.filter((v): v is VariantRow => !!v),
		}));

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
	const examples = examplesFor(activeBusiness?.category, formData.kind);
	const noun = isService ? "servicio" : "producto";

	// Con el permiso retirado se sigue viendo en los ya marcados, para poder quitarlo.
	const showAlcohol = formData.kind === "product" && (!!activeBusiness?.alcoholAllowed || options.isAlcohol);

	const patchForm = (patch: Partial<typeof formData>) => setFormData((p) => ({ ...p, ...patch }));
	const patchOptions = (patch: Partial<typeof options>) => {
		setOptions((p) => ({ ...p, ...patch }));
		clearError("options");
	};

	const row = (key: ProductOption, label: string, hint: string, value: string | null, empty: string): Setting => ({
		key,
		label,
		hint,
		value: value || empty,
		set: !!value,
		onPress: () => setSheet(key),
	});
	const switchRow = (key: string, label: string, hint: string, value: boolean, onChange: (v: boolean) => void): Setting => ({ key, label, hint, toggle: { value, onChange } });

	const unitLabel = SALE_UNITS.find((u) => u.value === options.saleUnit)?.label ?? "";
	const hasVariants = !isService && options.variants.length > 0;
	const hasGroups = formData.selectedModifierGroups.length > 0;

	// Todo lo opcional, con su valor. Variantes y modificadores con contenido se ven como lista, no como fila.
	const optionRows: Partial<Record<ProductOption, Setting>> = {
		...(!hasGroups && { modifiers: { key: "modifiers", label: "Extras y modificadores", hint: `${examples.group}: ${examples.option}…`, value: "Agregar", onPress: addGroups } }),
		priceType: switchRow("priceType", "Precio aproximado", "El final lo fijas al terminar", formData.priceType === "estimated", (v) => patchForm({ priceType: v ? "estimated" : "fixed" })),
		maxPerOrder: row("maxPerOrder", isService ? "Máximo por cita" : "Máximo por pedido", "Límite por cliente", formData.maxPerOrder, "Sin límite"),
		compareAt: row("compareAt", "Precio anterior", "Se muestra tachado, como oferta", formData.compareAtPrice && `$${formData.compareAtPrice}`, "No"),
		...(formData.showImage && { photos: row("photos", "Más fotos", "", options.extraImages.length ? countOf(options.extraImages.length, "foto", "fotos") : null, "Sin agregar") }),
		showImage: switchRow("showImage", "Mostrar imagen", "", formData.showImage, (v) => patchForm({ showImage: v, imageUrl: v ? formData.imageUrl : "" })),
		...(!isService && {
			...(!hasVariants && {
				variants: { key: "variants", label: "Tamaños o variantes", hint: `${examples.variant}…`, value: "Agregar", onPress: addVariant },
				stock: row("stock", "Inventario", "Se agota solo al venderse", formData.stock, "Sin control"),
			}),
			allowNote: switchRow("allowNote", "Notas del cliente", "Que escriba un detalle", formData.allowNote, (v) => patchForm({ allowNote: v })),
			unit: row("unit", "Venta por peso o medida", "Kilo, metro, litro", options.saleUnit === "piece" ? null : unitLabel, "Por pieza"),
			tiers: row("tiers", "Precio por mayoreo", "Más barato por cantidad", options.tiers.length ? countOf(options.tiers.length, "escalón", "escalones") : null, "No"),
			lead: row("lead", "Por encargo", "Pide horas de anticipación", options.leadTimeHours && `${options.leadTimeHours} h`, "No"),
			file: row("file", "Archivo del cliente", "Diseño, foto o documento", options.asksFile ? options.attachmentLabel || "Sí" : null, "No"),
			tags: row("tags", "Etiquetas", examples.tags, formData.tags.length ? countOf(formData.tags.length, "etiqueta", "etiquetas") : null, "Ninguna"),
			calories: row("calories", "Calorías", "", formData.calories, "Sin dato"),
		}),
	};
	const recommended = isService ? [] : recommendedOptions(activeBusiness?.category);
	const recommendedRows = recommended.map((k) => optionRows[k]).filter((r): r is Setting => !!r);
	const otherRows = (Object.keys(optionRows) as ProductOption[]).filter((k) => !recommended.includes(k)).map((k) => optionRows[k]!);
	// En teléfono las demás se abren con un botón; las que ya tienen dato se ven siempre.
	const expanded = showAll || isTablet || isService;
	const shownOthers = expanded ? otherRows : otherRows.filter((r) => r.set || r.toggle?.value === true && r.key !== "showImage");
	const hiddenCount = otherRows.length - shownOthers.length;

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
			/>

			<FormScrollView
				ref={validation.scrollRef as any}
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				<FormColumns>
				<FormBlock>
				{formData.showImage && (
					<ImageField
						label={`Imagen del ${noun}`}
						uri={formData.imageUrl}
						disabled={loadings.save}
						onPick={(imageUrl) => setFormData({ ...formData, imageUrl })}
						onRemove={() => setFormData({ ...formData, imageUrl: "" })}
					/>
				)}
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label={isService ? "Nombre del servicio" : "Nombre del artículo"}
						maxLength={100}
						placeholder={`Ej. ${examples.product}`}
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
				{isService && (
					<View ref={validation.field("duration")} collapsable={false}>
						<InputField
							label="Tiempo máximo de ejecución (minutos)"
							placeholder="Ej. 60"
							value={formData.durationMinutes}
							onChangeText={(val) => {
								setFormData({ ...formData, durationMinutes: val.replace(/\D/g, "") });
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
				<InputField
					label="Descripción (opcional)"
					maxLength={500}
					placeholder={examples.description}
					value={formData.description}
					onChangeText={(val) => setFormData({ ...formData, description: val })}
					{...keys.field(3)} multiline
					editable={!loadings.save}
				/>
				</FormBlock>

				<FormBlock side="right">
				{hasVariants && (
					<>
						<LinkedItemsField
							label="Tamaños o variantes"
							emptyText=""
							addLabel="Nueva variante"
							items={options.variants.map((v) => ({
								id: v.id!,
								title: v.name,
								subtitle: v.price !== "" ? `MXN$${parseAmount(v.price).toFixed(2)}` : "Precio del producto",
								imageUrl: v.imageUrl,
							}))}
							disabled={loadings.save}
							addDisabled={options.variants.length >= MAX_VARIANTS}
							onAdd={addVariant}
							onReorder={orderVariants}
							onRemove={removeVariant}
							onPressItem={editVariant}
						/>
						{options.variants.length >= MAX_VARIANTS && (
							<Text style={[styles.hint, { color: subTextColor }]}>Máximo {MAX_VARIANTS} variantes por producto.</Text>
						)}
					</>
				)}
				{hasGroups && (
					<LinkedItemsField
						label="Extras y modificadores"
						emptyText=""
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
						onReorder={orderGroups}
						onRemove={handleRemoveModifierGroup}
					/>
				)}
				<View ref={validation.field("compareAt")} collapsable={false}>
					<SettingList title={isService ? "Opciones" : "Recomendado para tu giro"} disabled={loadings.save} items={isService ? shownOthers : recommendedRows} />
					{!isService && <SettingList title="Más opciones" disabled={loadings.save} items={shownOthers} />}
					<FieldError flush message={errors.compareAt} />
				</View>
				<View ref={validation.field("options")} collapsable={false}>
					<FieldError flush message={errors.options} />
				</View>
				{hiddenCount > 0 && (
					<SecondaryButton title={`Ver ${countOf(hiddenCount, "opción más", "opciones más")}`} onPress={() => setShowAll(true)} style={styles.showAll} />
				)}
				<SettingList
					title="Estado"
					disabled={loadings.save}
					items={[
						switchRow("available", "Visible para clientes", "", formData.isAvailable, (v) => patchForm({ isAvailable: v })),
						...(showAlcohol ? [switchRow("alcohol", "Contiene alcohol", "Solo se entrega a mayores de 18 años", options.isAlcohol, (isAlcohol) => patchOptions({ isAlcohol }))] : []),
					]}
				/>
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
			<AddItemSheet choice={adding} onClose={() => setAdding(null)} />

			<SettingSheet visible={sheet === "stock"} title="Inventario" hint="Cuando llegue a 0 se marca como agotado." onClose={() => setSheet(null)} onRemove={formData.stock ? () => patchForm({ stock: "" }) : undefined}>
				<InputField
					label={`Disponibles${portions}`}
					placeholder="Sin control de inventario"
					value={formData.stock}
					onChangeText={(val) => patchForm({ stock: val.replace(/\D/g, "") })}
					keyboardType="number-pad"
					maxLength={6}
					editable={!loadings.save}
				/>
			</SettingSheet>
			<SettingSheet visible={sheet === "maxPerOrder"} title={isService ? "Máximo por cita" : "Máximo por pedido"} hint="Lo más que puede pedir un cliente de una vez." onClose={() => setSheet(null)} onRemove={formData.maxPerOrder ? () => patchForm({ maxPerOrder: "" }) : undefined}>
				<InputField
					label={`Máximo${portions}`}
					placeholder="Sin límite propio"
					value={formData.maxPerOrder}
					onChangeText={(val) => patchForm({ maxPerOrder: val.replace(/\D/g, "") })}
					keyboardType="number-pad"
					maxLength={4}
					editable={!loadings.save}
				/>
			</SettingSheet>
			<SettingSheet visible={sheet === "calories"} title="Calorías" hint="" onClose={() => setSheet(null)} onRemove={formData.calories ? () => patchForm({ calories: "" }) : undefined}>
				<InputField
					label="Calorías"
					placeholder="Ej. 650"
					value={formData.calories}
					onChangeText={(val) => patchForm({ calories: val.replace(/\D/g, "") })}
					keyboardType="number-pad"
					maxLength={5}
					editable={!loadings.save}
				/>
			</SettingSheet>
			<SettingSheet visible={sheet === "compareAt"} title="Precio anterior" hint="Debe ser mayor que el precio actual." onClose={() => setSheet(null)} onRemove={formData.compareAtPrice ? () => { patchForm({ compareAtPrice: "" }); clearError("compareAt"); } : undefined}>
				<InputField money
					label={perUnit ? `Precio anterior por ${priceUnit}` : "Precio anterior"}
					placeholder="0.00"
					value={formData.compareAtPrice}
					onChangeText={(val) => {
						patchForm({ compareAtPrice: val });
						clearError("compareAt");
					}}
					editable={!loadings.save}
				/>
			</SettingSheet>
			<SettingSheet visible={sheet === "unit"} title="Venta por peso o medida" hint="" onClose={() => setSheet(null)} onRemove={options.saleUnit !== "piece" ? () => patchOptions({ saleUnit: "piece", unitStep: "1" }) : undefined}>
				<ProductOptionsFields part="unit" value={options} onChange={(next) => { setOptions(next); clearError("options"); }} disabled={loadings.save} canEditPrices={canEditPrices} />
			</SettingSheet>
			<SettingSheet visible={sheet === "tiers"} title="Precio por mayoreo" hint="Más barato a partir de cierta cantidad." onClose={() => setSheet(null)} onRemove={options.tiers.length ? () => patchOptions({ tiers: [] }) : undefined}>
				<ProductOptionsFields part="tiers" value={options} onChange={(next) => { setOptions(next); clearError("options"); }} disabled={loadings.save} canEditPrices={canEditPrices} />
			</SettingSheet>
			<SettingSheet visible={sheet === "lead"} title="Por encargo" hint="Vacío = se entrega al momento." onClose={() => setSheet(null)} onRemove={options.leadTimeHours ? () => patchOptions({ leadTimeHours: "" }) : undefined}>
				<ProductOptionsFields part="lead" value={options} onChange={(next) => { setOptions(next); clearError("options"); }} disabled={loadings.save} canEditPrices={canEditPrices} />
			</SettingSheet>
			<SettingSheet visible={sheet === "file"} title="Archivo del cliente" hint="" onClose={() => setSheet(null)} onRemove={options.asksFile ? () => patchOptions({ asksFile: false, attachmentLabel: "", attachmentRequired: true, attachmentCount: "manual" }) : undefined}>
				<ProductOptionsFields part="file" value={options} onChange={(next) => { setOptions(next); clearError("options"); }} disabled={loadings.save} canEditPrices={canEditPrices} />
			</SettingSheet>
			<SettingSheet visible={sheet === "tags"} title="Etiquetas" onClose={() => setSheet(null)} onRemove={formData.tags.length ? () => patchForm({ tags: [] }) : undefined}>
				<View style={styles.chips}>
					{PRODUCT_TAGS.map((t) => {
						const on = formData.tags.includes(t.value);
						return <Chip key={t.value} label={t.label} active={on} onPress={() => patchForm({ tags: on ? formData.tags.filter((x) => x !== t.value) : [...formData.tags, t.value] })} />;
					})}
				</View>
			</SettingSheet>
			<SettingSheet visible={sheet === "photos"} title="Más fotos" onClose={() => setSheet(null)}>
				<ExtraPhotosField photos={options.extraImages} onChange={(extraImages) => patchOptions({ extraImages })} disabled={loadings.save} />
			</SettingSheet>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	hint: { fontSize: FontSize.xs, marginHorizontal: 5, marginBottom: 5 },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm, paddingVertical: Spacing.sm },
	showAll: { marginTop: Spacing.md },
	scrollContent: {
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.lg,
	},
	centered: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
	bottomContainer: {
		padding: Spacing.md,
		borderTopWidth: 1,
	},
});
