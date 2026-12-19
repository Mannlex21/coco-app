import { useMemo, useState } from "react";
import { PRODUCT_TAGS } from "@coco/shared/core/entities";
import { isDraft, isSoldOut } from "@coco/shared/hooks/supabase";
import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation } from "@react-navigation/native";
import {
	ActivityIndicator,
	RefreshControl,
	StyleSheet,
	View,
} from "react-native";
import {
	AlphabeticalList,
	FilterButton,
	activeFilterCount,
	type FilterGroup,
	type FilterValues,
	EmptyState,
	SearchInput,
	FloatingButton,
} from "@coco/shared/components";
import { ProductListItem } from "@/screens/Catalog/Tabs/Products/components/ProductListItem";
import { ProductGridItem } from "@/screens/Catalog/Tabs/Products/components/ProductGridItem";
import { useProductsTab } from "@/hooks/useProductsTab";
import { useAppStore } from "@coco/shared/hooks";

interface Props {
	/** Catálogo de servicios: cambia los textos y lo que se da de alta. */
	service?: boolean;
	/** Muestra solo un tipo (negocios que venden y además dan servicios). */
	kind?: "product" | "service";
}

export const ProductsTab = ({ service, kind }: Props) => {
	const canEditCatalog = usePermission("catalog_edit");
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);
	const columns = useGridColumns();
	const { user, appRole } = useAppStore();
	const {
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
	} = useProductsTab();
	const role = appRole ?? user?.role;
	const [filters, setFilters] = useState<FilterValues>({});
	const hasServices = !kind && products.some((p) => p.kind === "service");
	const filterGroups: FilterGroup[] = [
		// defaultValue es el viewType actual a propósito para que nunca cuente como filtro activo.
		{ key: "view", title: "Vista", viewPicker: true, defaultValue: viewType, options: [{ value: "list", label: "Lista" }, { value: "grid", label: "Cuadrícula" }] },
		{ key: "availability", title: "Disponibilidad", options: [{ value: "available", label: "Disponibles" }, { value: "paused", label: "Pausados" }] },
		{ key: "section", title: "Sección", options: [{ value: "none", label: "Sin sección (borradores)" }] },
		...(hasServices ? [{ key: "kind", title: "Tipo", options: [{ value: "product", label: "Productos" }, { value: "service", label: "Servicios" }] }] : []),
		{ key: "stock", title: "Inventario", options: [{ value: "tracked", label: "Con inventario" }, { value: "soldout", label: "Agotados" }] },
		{ key: "tag", title: "Etiqueta", options: PRODUCT_TAGS.map((t) => ({ value: t.value, label: t.label })) },
	];
	const visible = useMemo(
		() =>
			products.filter(
				(p) =>
					(!kind || p.kind === kind) &&
					(!filters.availability || (filters.availability === "available") === p.isAvailable) &&
					(filters.section !== "none" || isDraft(p)) &&
					(!filters.kind || p.kind === filters.kind) &&
					(!filters.stock || (filters.stock === "tracked" ? p.stock !== null : isSoldOut(p))) &&
					(!filters.tag || (p.tags as string[]).includes(filters.tag)),
			),
		[products, filters, kind],
	);

	return (
		<>
			<View
				style={[
					styles.subHeaderContainer,
					{ borderBottomColor: colors.borderLight },
				]}
			>
				<View style={styles.searchRow}>
					<FilterButton groups={filterGroups} values={{ ...filters, view: viewType }} onChange={({ view, ...rest }) => { if (view) setViewType(view as 'list' | 'grid'); setFilters(rest); }} />
					<View style={styles.searchFlex}>
						<SearchInput
							value={searchTerm}
							onChangeText={setSearchTerm}
							onSearch={handleSearch}
							onClear={handleClearSearch}
							colors={colors}
							placeholder={service ? "Buscar servicio" : "Buscar producto"}
						/>
					</View>
				</View>
			</View>

			<AlphabeticalList
				items={visible}
				getName={(p) => p.name}
				getKey={(p) => p.id}
				columns={viewType === "grid" ? columns : 1}
				rowStyle={styles.gridRow}
				contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
				refreshControl={
					<RefreshControl
						refreshing={loadings.refresh}
						onRefresh={onRefresh}
						colors={[colors.businessBg]}
					/>
				}
				ListEmptyComponent={
					loadings.fetch && !loadings.refresh ? (
						<View style={styles.loaderContainer}>
							<ActivityIndicator
								size="large"
								color={colors.businessBg}
							/>
						</View>
					) : (
						<EmptyState
							isFiltering={searchTerm.trim().length > 0 || activeFilterCount(filters) > 0}
							colors={colors}
						/>
					)
				}
				renderItem={(item) =>
					viewType === "grid" ? (
						<ProductGridItem
							item={item}
							colors={colors}
							onPress={() => handleOpenMenu(item)}
							role={role}
						/>
					) : (
						<ProductListItem
							item={item}
							colors={colors}
							onPress={() => handleOpenMenu(item)}
							role={role}
						/>
					)
				}
			/>

			{canEditCatalog && (
				<FloatingButton
					label={service ? "Nuevo Servicio" : "Nuevo Producto"}
					iconName="add"
					onPress={() =>
						navigation.navigate("ProductForm", {
							title: service ? "Nuevo Servicio" : "Nuevo Producto",
							kind: service ? "service" : "product",
						})
					}
				/>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	searchRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	searchFlex: { flex: 1 },

	subHeaderContainer: {
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	listContent: {
		paddingHorizontal: Spacing.md,
		flexGrow: 1,
	},
	// Márgenes negativos: compensan el relleno lateral de cada tarjeta para alinear con el resto de la lista.
	gridRow: {
		marginHorizontal: -Spacing.xs,
	},
	loaderContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		minHeight: 200,
	},
});
