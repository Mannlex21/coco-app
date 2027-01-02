import { friendlyError } from "@coco/shared/utils/friendlyError";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useToast } from "@coco/shared/providers/ToastContext";
import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	StyleSheet,
	View,
} from "react-native";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	useTheme,
	useProduct,
	useCrossSells,
	useAppStore,
} from "@coco/shared/hooks";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { FontSize, Spacing } from "@coco/shared/config/theme";
// Importamos el picker que acabamos de crear
import {
	ScreenHeader,
	InputField,
	PrimaryButton,
	saveBarButtonStyle,
	VisualizationPicker,
} from "@coco/shared/components";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
import { SettingList, SettingSheet } from "@/components/SettingList";

interface RouteParams {
	title?: string;
	groupId?: string;
	originProductId: string;
}

const money = (n: number) => `$${Number(n).toFixed(2)}`;

export const CrossSellAssociation = () => {
	const navigation = useNavigation<any>();
	const route = useRoute();
	const insets = useSafeAreaInsets();
	const { title, groupId, originProductId } =
		(route.params as RouteParams) || {};

	const { colors } = useTheme();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const { activeBusiness } = useAppStore();
	const [errors, setErrors] = useState<{ name?: string; products?: string }>({});
	// Si el guardado falla a medias, el grupo ya existe: el reintento debe actualizarlo, no crear otro.
	const [currentGroupId, setCurrentGroupId] = useState(groupId);

	const { products, loadings: productLoadings } = useProduct();
	const {
		crossSellGroups,
		loadings: crossSellLoadings,
		saveCrossSellGroup,
	} = useCrossSells();

	// 1️⃣ Agregamos visualizationType al estado inicial
	const [formData, setFormData] = useState({
		name: "",
		isAvailable: true,
		visualizationType: "list" as "list" | "grid",
		selectedCrossSellProducts: [] as any[],
	});

	const originProductName =
		products.find((p) => p.id === originProductId)?.name || "Producto";

	useEffect(() => {
		loadData();
	}, []);

	const loadData = async () => {
		if (!activeBusiness?.id || !groupId) return;

		try {
			const currentGroup = crossSellGroups.find((g) => g.id === groupId);
			if (currentGroup) {
				const mappedProducts = currentGroup.items
					? currentGroup.items.map((i: any) => {
							return {
								// 🛡️ Usamos suggestedProductId que es el ID REAL del producto
								id: i.suggestedProductId || i.id,
								name: i.name || "Producto sin nombre",
								price: i.normalPrice || 0,
							};
						})
					: [];

				setFormData({
					name: currentGroup.name,
					isAvailable: currentGroup.isAvailable ?? true,
					visualizationType: currentGroup.visualizationType || "list",
					selectedCrossSellProducts: mappedProducts,
				});
			}
		} catch (error) {
			console.error("Error cargando datos de edición:", error);
		}
	};

	const handleInputChange = (key: keyof typeof formData, value: any) => {
		setFormData((prev) => ({ ...prev, [key]: value }));
	};

	const [editingView, setEditingView] = useState(false);

	const handleSave = async () => {
		if (!originProductId) {
			return validation.notice.show("error", "Falta el identificador del producto base.");
		}

		const found: { name?: string; products?: string } = {};
		if (!formData.name.trim()) found.name = "Escribe el nombre del grupo";
		if (formData.selectedCrossSellProducts.length === 0) found.products = "Agrega al menos un producto";
		setErrors(found);
		if (!validation.report(found)) return;

		try {
			const itemsToSave = formData.selectedCrossSellProducts.map(
				(p, index) => ({
					suggested_product_id: p.id,
					position: index + 1,
				}),
			);

			await saveCrossSellGroup(originProductId, currentGroupId, {
				name: formData.name.trim(),
				is_available: formData.isAvailable,
				visualization_type: formData.visualizationType,
				items: itemsToSave,
			}, setCurrentGroupId);

			showToast("Ventas cruzadas guardadas");
			navigation.goBack();
		} catch (error) {
			console.error(error);
			validation.notice.show("error", friendlyError(error, "No pudimos guardar las ventas cruzadas en este momento."));
		}
	};

	const addProduct = (item: any) =>
		setFormData((prev) => ({ ...prev, selectedCrossSellProducts: [...prev.selectedCrossSellProducts, item] }));

	const handleRemoveProduct = (productId: string) => {
		const filtered = formData.selectedCrossSellProducts.filter(
			(p) => p.id !== productId,
		);
		handleInputChange("selectedCrossSellProducts", filtered);
	};

	const isSaving = crossSellLoadings.saveGroup || crossSellLoadings.saveItems;

	if (productLoadings.fetch || crossSellLoadings.fetch) {
		return (
			<View
				style={[
					styles.centered,
					{ backgroundColor: colors.backgroundLight },
				]}
			>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		);
	}

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={title || "Grupo de sugerencias"}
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
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label="Nombre del grupo de sugerencias"
						placeholder="Ej. ¿Algo más? o Completa tu compra"
						value={formData.name}
						onChangeText={(val) => {
							handleInputChange("name", val);
							if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
						}}
						maxLength={100}
						error={errors.name}
						editable={!isSaving}
						{...keys.last(0, handleSave, isSaving)}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<LinkedItemsField
					label="Productos sugeridos"
					emptyText="Todavía no hay productos. Agrega los que quieras ofrecer junto con este."
					addLabel="Agregar"
					items={formData.selectedCrossSellProducts.map((p) => ({
						id: p.id,
						title: p.name,
						subtitle: money(p.price ?? 0),
					}))}
					disabled={isSaving}
					onAdd={() =>
						navigation.navigate("CrossSellItemsConfig", {
							originProductId,
							alreadySelectedProductIds: formData.selectedCrossSellProducts.map((p) => p.id),
							onSaveConfig: addProduct,
						})
					}
					onReorder={(ids) =>
						setFormData((prev) => ({
							...prev,
							selectedCrossSellProducts: ids
								.map((id) => prev.selectedCrossSellProducts.find((p) => p.id === id))
								.filter(Boolean),
						}))
					}
					onRemove={(id) => {
						if (!isSaving) handleRemoveProduct(id);
					}}
				/>
				<View ref={validation.field("products")} collapsable={false}>
					<FieldError flush message={formData.selectedCrossSellProducts.length === 0 ? errors.products : null} />
				</View>
				</FormBlock>

				<FormBlock>
				<SettingList title="Se ofrece al pedir" items={[{ key: "base", label: originProductName }]} />
				<SettingList
					title="Opcional"
					disabled={isSaving}
					items={[
						{ key: "view", label: "Cómo se ve", value: formData.visualizationType === "grid" ? "Cuadrícula" : "Lista", set: true, onPress: () => setEditingView(true) },
						{ key: "available", label: "Visible para clientes", toggle: { value: formData.isAvailable, onChange: (val) => handleInputChange("isAvailable", val) } },
					]}
				/>
				</FormBlock>

				</FormColumns>
			</FormScrollView>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{
						borderTopColor: colors.borderLight,
						backgroundColor: colors.backgroundLight,
					},
					isSaving && { opacity: 0.5 },
				]}
			>
				<PrimaryButton
					title={`Guardar cambios`}
					style={saveBarButtonStyle}
					onPress={handleSave}
					disabled={isSaving}
					loading={isSaving}
					marginBottom={
						Math.max(insets.bottom, Spacing.md)
					}
				/>
			</StickyFooter>
			<SettingSheet visible={editingView} title="Cómo se ve" onClose={() => setEditingView(false)}>
				<VisualizationPicker
					type={formData.visualizationType}
					setType={(type) => handleInputChange("visualizationType", type)}
					label="Estilo de visualización"
				/>
			</SettingSheet>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: { paddingHorizontal: 16, paddingBottom: 20 },
	centered: { flex: 1, justifyContent: "center", alignItems: "center" },
	bottomContainer: { padding: 16, borderTopWidth: 1 },
});
