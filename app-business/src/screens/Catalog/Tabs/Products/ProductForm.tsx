import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { FormColumns, ColumnBreak } from "@coco/shared/components/FormColumns";
import { countOf } from "@coco/shared/utils/plural";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useEffect, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	ActivityIndicator,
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
	ScreenHeader,
	InputField,
	ToggleField,
	PrimaryButton,
	saveBarButtonStyle,
} from "@coco/shared/components";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
import {
	PRODUCT_TAGS,
	type PriceType,
	type ProductKind,
} from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import * as ImagePicker from "expo-image-picker";
import { amountLabel } from "@coco/shared/core/productOptions";
import { ProductOptionsFields } from "./components/ProductOptionsFields";
import { emptyOptions, optionsFromProduct, optionsProblem, toOptionsInput } from "./productOptionsForm";

type ProductErrors = Partial<Record<"name" | "duration" | "price" | "compareAt" | "options", string>>;

interface RouteParams {
	title?: string;
	productId?: string;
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
	const keys = useFormKeys();
	const { saveProduct, getProductById, loadings } = useProduct();
	const { modifierGroups, refetch: fetchModifierGroups } =
		useModifiersGroup();

	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [loading, setLoading] = useState(false);
	const [options, setOptions] = useState(emptyOptions);
	// Un producto sin sección es un borrador: los clientes no lo ven.
	const [inSections, setInSections] = useState(!!productId ? true : false);
	// Solo un negocio que atiende con cita puede ofrecer servicios.
	const offersServices = useAppStore(
		(s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);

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
		kind: "product" as ProductKind,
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
				const currentProduct = await getProductById(currentProductId);

				if (currentProduct) {
					setFormData({
						name: currentProduct.name,
						description: currentProduct.description || "",
						price: currentProduct.price?.toString() || "",
						imageUrl: currentProduct.imageUrl || "",
						showImage: currentProduct.showImage,
						allowNote: currentProduct.allowNote,
						isAvailable: currentProduct.isAvailable,
						compareAtPrice:
							currentProduct.compareAtPrice?.toString() || "",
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
					setOptions(optionsFromProduct(currentProduct));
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

	const handleSave = async () => {
		const isService = formData.kind === "service";
		const duration = Number.parseInt(formData.durationMinutes, 10);
		const price = Number.parseFloat(formData.price) || 0;
		const compareAtPrice = formData.compareAtPrice.trim()
			? Number.parseFloat(formData.compareAtPrice)
			: null;
		const found: ProductErrors = {};
		if (!formData.name.trim()) found.name = "El nombre del producto es obligatorio.";
		if (isService && !(duration >= 5 && duration <= 1440)) {
			found.duration = "Indica el tiempo máximo de ejecución del servicio (entre 5 y 1440 minutos).";
		}
		if (price < 0) found.price = "El precio no puede ser negativo.";
		if (compareAtPrice !== null && !(compareAtPrice > price)) {
			found.compareAt = "El precio anterior debe ser mayor que el precio actual.";
		}
		const problem = isService ? null : optionsProblem(options, price);
		if (problem) found.options = problem;
		setErrors(found);
		if (Object.keys(found).length > 0) return;

		try {
			const saved = await saveProduct(currentProductId, {
				name: formData.name.trim(),
				description: formData.description.trim(),
				price: Number.parseFloat(formData.price) || 0,
				imageUrl: formData.showImage ? formData.imageUrl : "",
				showImage: formData.showImage,
				allowNote: formData.allowNote,
				isAvailable: formData.isAvailable,
				compareAtPrice,
				maxPerOrder: toPositiveInt(formData.maxPerOrder),
				stock: isService ? null : toPositiveInt(formData.stock, true),
				calories: toPositiveInt(formData.calories, true),
				kind: formData.kind,
				priceType: formData.priceType,
				durationMinutes: isService ? duration : null,
				tags: formData.tags,
				modifierGroupIds: formData.selectedModifierGroups,
				options: toOptionsInput(options, isService),
			}, setCurrentProductId);
			setCurrentProductId(saved.id);
			// Ids de variantes y URL de las fotos recién subidas, para que el siguiente guardado no las duplique.
			const fresh = await getProductById(saved.id, true);
			if (fresh) setOptions(optionsFromProduct(fresh));
			// La foto local ya subió: se sustituye por la URL guardada para no subirla otra vez.
			setFormData((prev) =>
				prev.imageUrl === formData.imageUrl ? { ...prev, imageUrl: saved.imageUrl } : prev,
			);
			if (onCreated && !currentProductId) {
				const created = await getProductById(saved.id);
				if (created) {
					onCreated(created);
					navigation.goBack();
					return;
				}
			}
			showDialog({
				title: "¡Éxito!",
				message: inSections
						? "El producto ha sido guardado correctamente."
						: "El producto se guardó como borrador. Agrégalo a una sección para que los clientes lo vean.",
				intent: "success",
			});
		} catch (error) {
			console.error(error);
			// La foto no subió: el producto no se guardó y el formulario conserva lo escrito para reintentar.
			const imageError = error instanceof ImageUploadError;
			showDialog({
				title: imageError ? "No se pudo subir la foto" : "Error",
				message: imageError ? error.message : "No pudimos guardar el producto en este momento.",
				intent: "error",
			});
		}
	};

	const handleSelectImage = async () => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			showDialog({
				title: "Permiso denegado",
				message: "Necesitamos permiso para acceder a tus fotos.",
				type: "info",
			});
			return;
		}

		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect: [1, 1],
			quality: 0.5,
		});

		if (!result.canceled) {
			setFormData({ ...formData, imageUrl: result.assets[0].uri });
		}
	};

	const handleDeleteImage = () => {
		setFormData({
			...formData,
			imageUrl: "",
		});
	};

	if (loading) {
		return (
			<View style={[styles.centered, { backgroundColor: bgApp }]}>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={title || "Formulario Producto"}
				fontSizeTitle={FontSize.xl}
				onBack={() => navigation.goBack()}
			/>

			<KeyboardAwareScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={Spacing.md}
				showsVerticalScrollIndicator={false}
			>
				<FormColumns>
				<Text style={[styles.headerSub, { color: subTextColor }]}>
					Llena los datos del artículo para mostrarlo en tu catálogo.
				</Text>

				<SegmentedChoice
					label="Mostrar imagen"
					value={formData.showImage ? "yes" : "no"}
					options={[
						{ value: "yes", label: "Sí", icon: "image-outline" },
						{ value: "no", label: "No", icon: "eye-off-outline" },
					]}
					onChange={(v) => setFormData({ ...formData, showImage: v === "yes", imageUrl: v === "yes" ? formData.imageUrl : "" })}
					disabled={loadings.save}
					hint={formData.showImage ? undefined : "Este producto se mostrará a los clientes sin imagen."}
				/>

				{formData.showImage && (
					<>
				<Text style={[styles.fieldLabel, { color: subTextColor }]}>
					Imagen del producto
				</Text>
				<View style={{ width: "100%" }}>
					<TouchableOpacity
						style={[
							styles.imageContainer,
							{
								borderColor: colors.borderLight,
								backgroundColor: colors.inputBg,
							},
							loadings.save && { opacity: 0.5 },
						]}
						onPress={handleSelectImage}
						disabled={loadings.save}
					>
						{formData.imageUrl ? (
							<Image
								source={{ uri: formData.imageUrl }}
								style={styles.image}
								resizeMode="cover"
							/>
						) : (
							<View style={styles.imagePlaceholder}>
								<View style={styles.pureCssIcon}>
									<View
										style={[
											styles.iconVertical,
											{
												backgroundColor:
													colors.textSecondaryLight,
											},
										]}
									/>
									<View
										style={[
											styles.iconHorizontal,
											{
												backgroundColor:
													colors.textSecondaryLight,
											},
										]}
									/>
								</View>

								<Text
									style={[
										styles.placeholderText,
										{ color: colors.textSecondaryLight },
									]}
								>
									Subir imagen
								</Text>
							</View>
						)}
					</TouchableOpacity>

					{/* Botones de acción flotantes */}
					{formData.imageUrl && (
						<View style={styles.actionButtonsContainer}>
							<TouchableOpacity
								style={[
									styles.actionBtn,
									{
										backgroundColor: colors.surfaceLight,
										borderColor: colors.borderStrong,
									},
									loadings.save && { opacity: 0.5 },
								]}
								onPress={handleSelectImage}
								disabled={loadings.save}
							>
								<Text
									style={[
										styles.actionBtnText,
										{ color: colors.textPrimaryLight },
									]}
								>
									Cambiar
								</Text>
							</TouchableOpacity>

							<TouchableOpacity
								style={[
									styles.actionBtn,
									{
										backgroundColor: colors.errorLight,
										borderColor: colors.borderStrong,
									},
									loadings.save && { opacity: 0.5 },
								]}
								onPress={handleDeleteImage}
								disabled={loadings.save}
							>
								<Text
									style={[
										styles.actionBtnText,
										{ color: colors.error },
									]}
								>
									Eliminar
								</Text>
							</TouchableOpacity>
						</View>
					)}
				</View>

					</>
				)}

				<InputField
					label="Nombre del artículo"
					maxLength={100}
					placeholder="Ej. Hamburguesa Doble Queso"
					value={formData.name}
					onChangeText={(val) => {
						setFormData({ ...formData, name: val });
						clearError("name");
					}}
					error={errors.name}
					editable={!loadings.save}
					{...keys.next(0)}
				/>

				{offersServices && (
					<>
						<Text style={[styles.fieldLabel, { color: subTextColor }]}>
							¿Qué ofreces?
						</Text>
						<View style={styles.chips}>
							{choice("Producto", formData.kind === "product", () =>
								setFormData({ ...formData, kind: "product" }),
							)}
							{choice("Servicio con cita", formData.kind === "service", () =>
								setFormData({ ...formData, kind: "service" }),
							)}
						</View>
					</>
				)}

				<Text style={[styles.fieldLabel, { color: subTextColor }]}>
					Tipo de precio
				</Text>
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

				<InputField
					label={
						formData.priceType === "estimated"
							? "Precio aproximado (MXN)"
							: options.saleUnit !== "piece" && formData.kind === "product"
								? `Precio por ${amountLabel(options.saleUnit, Number(options.unitStep) || 0)} (MXN)`
								: "Precio (MXN)"
					}
					placeholder="0.00"
					value={formData.price}
					onChangeText={(val) => {
						setFormData({ ...formData, price: val.replace(/[^0-9.]/g, "") });
						clearError("price");
					}}
					maxLength={9}
					error={errors.price}
					keyboardType="numeric"
					editable={!loadings.save && canEditPrices}
					{...keys.next(1)}
				/>

				{formData.kind === "service" && (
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
				)}

				<InputField
					label="Precio anterior (opcional)"
					placeholder="Para mostrar el precio actual como oferta"
					value={formData.compareAtPrice}
					onChangeText={(val) => {
						setFormData({ ...formData, compareAtPrice: val.replace(/[^0-9.]/g, "") });
						clearError("compareAt");
					}}
					maxLength={9}
					error={errors.compareAt}
					keyboardType="numeric"
					editable={!loadings.save}
					{...keys.next(3)}
				/>

				<InputField
					label="Descripción"
					maxLength={500}
					placeholder="Ingredientes, porciones, etc..."
					value={formData.description}
					onChangeText={(val) =>
						setFormData({ ...formData, description: val })
					}
					{...keys.field(4)} multiline
					editable={!loadings.save}
				/>

				{formData.kind === "product" && (
					<>
						<ProductOptionsFields
							value={options}
							onChange={(next) => {
								setOptions(next);
								clearError("options");
							}}
							disabled={loadings.save}
							canEditPrices={canEditPrices}
							showImage={formData.showImage}
						/>
						{!!errors.options && <Text style={{ color: colors.error, marginHorizontal: 5 }}>{errors.options}</Text>}
					</>
				)}

				<ColumnBreak />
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

				<Text style={[styles.fieldLabel, { color: subTextColor }]}>
					Etiquetas
				</Text>
				<View style={styles.tags}>
					{PRODUCT_TAGS.map((tag) => {
						const on = formData.tags.includes(tag.value);
						return (
							<TouchableOpacity
								key={tag.value}
								disabled={loadings.save}
								activeOpacity={0.7}
								onPress={() =>
									setFormData({
										...formData,
										tags: on
											? formData.tags.filter(
													(t) => t !== tag.value,
												)
											: [...formData.tags, tag.value],
									})
								}
								style={[
									styles.tag,
									{
										backgroundColor: on
											? colors.businessBg
											: colors.inputBg,
										borderColor: on
											? colors.businessBg
											: borderColor,
									},
								]}
							>
								<Text
									style={{
										color: on
											? colors.textOnPrimary
											: colors.textSecondaryLight,
										fontSize: FontSize.sm,
										fontWeight: FontWeight.semibold,
									}}
								>
									{tag.label}
								</Text>
							</TouchableOpacity>
						);
					})}
				</View>

				<InputField
					label="Cantidad máxima por pedido (opcional)"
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
					{...keys.next(5)}
				/>

				{formData.kind === "product" && !options.hasVariants && (
					<InputField
						label="Inventario (opcional)"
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

				{formData.kind === "product" && (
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

				<View style={[styles.divider]}>
					<ToggleField
						label="Disponibilidad"
						activeDescription="Los clientes pueden ver este producto"
						inactiveDescription="Producto oculto"
						value={formData.isAvailable}
						onValueChange={(val) =>
							setFormData({ ...formData, isAvailable: val })
						}
						disabled={loadings.save}
					/>
				</View>
				</FormColumns>
			</KeyboardAwareScrollView>

			<View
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
			</View>
		</View>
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
