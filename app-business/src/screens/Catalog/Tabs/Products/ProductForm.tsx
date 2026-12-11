import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useEffect, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	ActivityIndicator,
	StyleSheet,
	View,
	Platform,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { ImageUploadError } from "@coco/shared/infrastructure/supabase/imageRules";
import {
	useModifiersGroup,
	useProduct,
	useSection,
} from "@coco/shared/hooks/supabase";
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
} from "@coco/shared/components";
import { FormChipSelector } from "@coco/shared/components";
import {
	PRODUCT_TAGS,
	type PriceType,
	type ProductKind,
} from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import * as ImagePicker from "expo-image-picker";

type ProductErrors = Partial<Record<"name" | "sections" | "duration" | "price" | "compareAt", string>>;

interface RouteParams {
	title?: string;
	productId?: string;
	sectionId?: string;
	returnScreen: string;
	selectedSections?: string[];
	selectedModifierGroups?: string[];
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
		sectionId,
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
	const { saveProduct, getProductById, loadings } = useProduct();
	const { sections, fetch: fetchSections } = useSection();
	const { modifierGroups, refetch: fetchModifierGroups } =
		useModifiersGroup();

	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [loading, setLoading] = useState(false);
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
		isAvailable: true,
		compareAtPrice: "",
		maxPerOrder: "",
		stock: "",
		calories: "",
		kind: "product" as ProductKind,
		priceType: "fixed" as PriceType,
		durationMinutes: "",
		tags: [] as string[],
		selectedSection: [] as string[],
		selectedModifierGroups: [] as string[],
	});

	useEffect(() => {
		loadData();
	}, []);

	useEffect(() => {
		const params = route.params as RouteParams;

		if (params?.selectedSections) {
			setFormData((prev) => ({
				...prev,
				selectedSection: params.selectedSections || [],
			}));
			navigation.setParams({ selectedSections: undefined });
		}
		if (params?.selectedModifierGroups) {
			setFormData((prev) => ({
				...prev,
				selectedModifierGroups: params.selectedModifierGroups || [],
			}));
			navigation.setParams({ selectedModifierGroups: undefined });
		}
	}, [route.params]);

	const loadData = async () => {
		setLoading(true);
		try {
			await fetchSections("");
			await fetchModifierGroups("");

			if (currentProductId) {
				const currentProduct = await getProductById(currentProductId);

				if (currentProduct) {
					setFormData({
						name: currentProduct.name,
						description: currentProduct.description || "",
						price: currentProduct.price?.toString() || "",
						imageUrl: currentProduct.imageUrl || "",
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
						selectedSection: currentProduct.sectionIds || [],
						selectedModifierGroups:
							currentProduct.modifierGroupIds || [],
					});
				}
			} else if (sectionId) {
				setFormData((prev) => ({
					...prev,
					selectedSection: [sectionId],
				}));
			}
		} catch (error) {
			console.error(error);
		} finally {
			setLoading(false);
		}
	};

	const handleRemoveSection = (id: string) => {
		setFormData((prev) => ({
			...prev,
			selectedSection: prev.selectedSection.filter(
				(secId) => secId !== id,
			),
		}));
	};

	const handleRemoveModifierGroup = (id: string) => {
		setFormData((prev) => ({
			...prev,
			selectedModifierGroups: prev.selectedModifierGroups.filter(
				(groupId) => groupId !== id,
			),
		}));
	};

	const handleSave = async () => {
		const isService = formData.kind === "service";
		const duration = Number.parseInt(formData.durationMinutes, 10);
		const price = Number.parseFloat(formData.price) || 0;
		const compareAtPrice = formData.compareAtPrice.trim()
			? Number.parseFloat(formData.compareAtPrice)
			: null;
		const found: ProductErrors = {};
		if (!formData.name.trim()) found.name = "El nombre del producto es obligatorio.";
		if (formData.selectedSection.length === 0) found.sections = "Debes seleccionar al menos una sección para este producto.";
		if (isService && !(duration >= 5 && duration <= 1440)) {
			found.duration = "Indica el tiempo máximo de ejecución del servicio (entre 5 y 1440 minutos).";
		}
		if (price < 0) found.price = "El precio no puede ser negativo.";
		if (compareAtPrice !== null && !(compareAtPrice > price)) {
			found.compareAt = "El precio anterior debe ser mayor que el precio actual.";
		}
		setErrors(found);
		if (Object.keys(found).length > 0) return;

		try {
			const saved = await saveProduct(currentProductId, {
				name: formData.name.trim(),
				description: formData.description.trim(),
				price: Number.parseFloat(formData.price) || 0,
				imageUrl: formData.imageUrl,
				isAvailable: formData.isAvailable,
				compareAtPrice,
				maxPerOrder: toPositiveInt(formData.maxPerOrder),
				stock: isService ? null : toPositiveInt(formData.stock, true),
				calories: toPositiveInt(formData.calories, true),
				kind: formData.kind,
				priceType: formData.priceType,
				durationMinutes: isService ? duration : null,
				tags: formData.tags,
				sectionIds: formData.selectedSection,
				modifierGroupIds: formData.selectedModifierGroups,
			}, setCurrentProductId);
			setCurrentProductId(saved.id);
			// La foto local ya subió: se sustituye por la URL guardada para no subirla otra vez.
			setFormData((prev) =>
				prev.imageUrl === formData.imageUrl ? { ...prev, imageUrl: saved.imageUrl } : prev,
			);
			if (returnScreen === "SectionsTab") {
				fetchSections("");
			}
			showDialog({
				title: "¡Éxito!",
				message: "El producto ha sido guardado correctamente.",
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
				<Text style={[styles.headerSub, { color: subTextColor }]}>
					Llena los datos del artículo para mostrarlo en tu catálogo.
				</Text>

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
				/>

				<InputField
					label="Descripción"
					maxLength={500}
					placeholder="Ingredientes, porciones, etc..."
					value={formData.description}
					onChangeText={(val) =>
						setFormData({ ...formData, description: val })
					}
					multiline
					editable={!loadings.save}
				/>

				<FormChipSelector
					label="¿En qué sección(es) aparece este producto?"
					addButtonLabel="Sección"
					disabled={loadings.save}
					items={sections.filter((section) =>
						formData.selectedSection?.includes(section.id),
					)}
					maxVisibleChips={3}
					getLabel={(item) => item.name}
					getKey={(item) => item.id}
					onPressAdd={() => {
						navigation.navigate("SectionPicker", {
							alreadySelectedSections: formData.selectedSection,
							returnScreen: "ProductForm",
						});
					}}
					onRemoveItem={(id) => handleRemoveSection(id)}
					onPressItem={() =>
						navigation.navigate("SectionPicker", {
							alreadySelectedSections: formData.selectedSection,
							returnScreen: "ProductForm",
						})
					}
				/>

				{!!errors.sections && formData.selectedSection.length === 0 && <Text style={{ color: colors.error, fontSize: FontSize.sm, marginLeft: 4 }}>{errors.sections}</Text>}

				<FormChipSelector
					label="¿Qué grupos de modificadores aplican?"
					addButtonLabel="Modificador"
					addButtonIcon="add"
					disabled={loadings.save}
					maxVisibleChips={3}
					items={modifierGroups.filter((group) =>
						formData.selectedModifierGroups?.includes(group.id),
					)}
					getLabel={(item) => item.name}
					getKey={(item) => item.id}
					onPressAdd={() => {
						navigation.navigate("ModifierGroupPicker", {
							alreadySelectedGroups:
								formData.selectedModifierGroups,
							returnScreen: "ProductForm",
						});
					}}
					onRemoveItem={(id) => handleRemoveModifierGroup(id)}
					onPressItem={() => {
						navigation.navigate("ModifierGroupPicker", {
							alreadySelectedGroups:
								formData.selectedModifierGroups,
							returnScreen: "ProductForm",
						});
					}}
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
				/>

				{formData.kind === "product" && (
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
				/>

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
			</KeyboardAwareScrollView>

			<View
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<PrimaryButton
					title={`Guardar cambios`}
					onPress={handleSave}
					disabled={loadings.save}
					loading={loadings.save}
					marginBottom={
						Platform.OS === "ios" ? insets.bottom : Spacing.md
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
