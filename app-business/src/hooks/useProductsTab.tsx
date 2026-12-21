import { useDebouncedSearch } from "@coco/shared/hooks/useDebouncedSearch";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import React, { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import { isSoldOut, useProduct } from "@coco/shared/hooks/supabase";
import { useContextMenu, useDialog } from "@coco/shared/providers";
import { Product } from "@coco/shared/core/entities";
import { MaterialIcons, Ionicons } from "@expo/vector-icons";
import { ContextMenuItem } from "@coco/shared/components/CustomContextMenu";
import { useTheme } from "@coco/shared/hooks/useTheme";

export const useProductsTab = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { showContextMenu } = useContextMenu();
	const canEditCatalog = usePermission("catalog_edit");
	const [viewType, setViewType] = useState<"list" | "grid">("list");


	const {
		products,
		onRefresh,
		searchTerm,
		setSearchTerm,
		deleteProduct,
		toggleProductAvailability,
		toggleSoldOut,
		duplicateProduct,
		fetchProducts,
		loadings,
	} = useProduct();

	const handleSearch = () => {
		fetchProducts(searchTerm);
	};
	useDebouncedSearch(searchTerm, handleSearch);

	const handleClearSearch = () => {
		setSearchTerm("");
		fetchProducts("");
	};

	const handleDelete = (productId: string, productName: string) => {
		showDialog({
			title: "Eliminar Producto",
			message: `¿Estás seguro de que quieres eliminar "${productName}"?`,
			intent: "warning",
			type: "options",
			onConfirm: async () => {
				try {
					await deleteProduct(productId);
					showDialog({
						title: "Eliminado",
						message: "Producto borrado con éxito.",
						intent: "success",
					});
				} catch (error) {
					console.log(error);
					showDialog({
						title: "Error",
						message: "No se pudo borrar el producto.",
						intent: "error",
					});
				}
			},
		});
	};

	const getMenuOptions = (product: Product): ContextMenuItem[] => {
		if (!product || !colors) return [];
		return [
			{
				label: product.isAvailable
					? "Pausar Producto"
					: "Activar Producto",
				icon: product.isAvailable ? (
					<Ionicons
						name="pause"
						size={20}
						color={colors.textPrimaryLight}
					/>
				) : (
					<Ionicons
						name="play"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () =>
					toggleProductAvailability(product.id, product.isAvailable),
			},
			{
				label: isSoldOut(product)
					? "Volver a vender hoy"
					: "Agotado por hoy",
				icon: (
					<MaterialIcons
						name="event-busy"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () =>
					toggleSoldOut(product).catch(() =>
						showDialog({
							title: "Error",
							message: "No se pudo actualizar el producto.",
							intent: "error",
						}),
					),
			},
			{
				label: "Duplicar Producto",
				icon: (
					<MaterialIcons
						name="content-copy"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () =>
					duplicateProduct(product.id).catch(() =>
						showDialog({
							title: "Error",
							message: "No se pudo duplicar el producto.",
							intent: "error",
						}),
					),
			},
			{
				label: product.kind === "service" ? "Editar Servicio" : "Editar Producto",
				icon: (
					<MaterialIcons
						name="edit"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () => {
					navigation.navigate("ProductForm", {
						title: product.kind === "service" ? "Editar Servicio" : "Editar Producto",
						productId: product.id,
					});
				},
			},
			{
				label: product.kind === "service" ? "Eliminar Servicio" : "Eliminar Producto",
				icon: (
					<MaterialIcons
						name="delete"
						size={20}
						color={colors.error}
					/>
				),
				textColor: colors.error,
				iconBg: colors.errorLight,
				onPress: () => handleDelete(product.id, product.name),
			},
		];
	};

	const handleOpenMenu = (product: Product) => {
		if (!canEditCatalog) return;

		showContextMenu(
			product?.name || "",
			getMenuOptions(product),
			product?.description || "Sin descripción",
		);
	};

	return {
		products,
		onRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
		viewType,
		setViewType,
		loadings,
	};
};
