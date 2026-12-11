import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation } from "@react-navigation/native";
import {
	ActivityIndicator,
	FlatList,
	RefreshControl,
	StyleSheet,
	View,
} from "react-native";
import {
	EmptyState,
	SearchInput,
	FloatingButton,
	VisualizationPicker,
} from "@coco/shared/components";
import { ProductListItem } from "@/screens/Catalog/Tabs/Products/components/ProductListItem";
import { ProductGridItem } from "@/screens/Catalog/Tabs/Products/components/ProductGridItem";
import { useProductsTab } from "@/hooks/useProductsTab";
import { useAppStore } from "@coco/shared/hooks";

export const ProductsTab = () => {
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

	return (
		<>
			<View
				style={[
					styles.subHeaderContainer,
					{ borderBottomColor: colors.borderLight },
				]}
			>
				<SearchInput
					value={searchTerm}
					onChangeText={setSearchTerm}
					onSearch={handleSearch}
					onClear={handleClearSearch}
					colors={colors}
					placeholder="Buscar producto"
				/>
				<View style={styles.pickerContainer}>
					<VisualizationPicker
						type={viewType}
						setType={setViewType}
						showLabel={false}
					/>
				</View>
			</View>

			<FlatList
				key={viewType === "grid" ? `g${columns}` : "l"}
				data={products}
				keyExtractor={(item) => item.id}
				numColumns={viewType === "grid" ? columns : 1}
				contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
				columnWrapperStyle={
					viewType === "grid" ? styles.gridRow : undefined
				}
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
							isFiltering={searchTerm.trim().length > 0}
							colors={colors}
						/>
					)
				}
				renderItem={({ item }) =>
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
					label="Nuevo Producto"
					iconName="add"
					onPress={() =>
						navigation.navigate("ProductForm", {
							title: "Nuevo Producto",
						})
					}
				/>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	subHeaderContainer: {
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	pickerContainer: {
		marginTop: Spacing.xs,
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
