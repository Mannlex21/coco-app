import { useMemo, useState } from "react";
import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import {
	FlatList,
	StyleSheet,
	RefreshControl,
	TouchableOpacity,
	View,
	ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { Spacing } from "@coco/shared/config/theme";
import { useSectionsTab } from "@/hooks/useSectionsTab";
import { SectionItem } from "@/screens/Catalog/Tabs/Sections/components/SectionItem";
import {
	AlphabeticalList,
	FilterButton,
	FloatingButton,
	SearchInput,
	EmptyState,
	activeFilterCount,
	type FilterGroup,
	type FilterValues,
} from "@coco/shared/components";

export const SectionsTab = ({ kind }: { kind: "product" | "service" }) => {
	const canEditCatalog = usePermission("catalog_edit");
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);

	const {
		sections: allSections,

		handleRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
		movingSectionId,
		loadings,
	} = useSectionsTab();

	const [filters, setFilters] = useState<FilterValues>({});
	const filterGroups: FilterGroup[] = [
		{
			key: "sort",
			title: "Ordenar por",
			defaultValue: "order",
			options: [
				{ value: "order", label: "Mi orden" },
				{ value: "abc", label: "A–Z" },
			],
		},
		{ key: "availability", title: "Disponibilidad", options: [{ value: "available", label: "Disponibles" }, { value: "paused", label: "Pausadas" }] },
		{ key: "view", title: "Vista", options: [{ value: "list", label: "Lista" }, { value: "grid", label: "Cuadrícula" }] },
		{ key: "products", title: "Productos", options: [{ value: "with", label: "Con productos" }, { value: "empty", label: "Vacías" }] },
	];
	// Cada catálogo ve sus secciones con lo suyo; una vacía aún no es de ninguno y sale en los dos.
	const sections = useMemo(
		() =>
			allSections
				.filter((s) => s.products.length === 0 || s.products.some((p) => p.kind === kind))
				.map((s) => ({ ...s, products: s.products.filter((p) => p.kind === kind) })),
		[allSections, kind],
	);
	const byAbc = filters.sort === "abc";
	const visible = useMemo(
		() =>
			sections.filter(
				(s) =>
					(!filters.availability || (filters.availability === "available") === s.isAvailable) &&
					(!filters.view || s.visualizationType === filters.view) &&
					(!filters.products || (filters.products === "with") === (s.products.length > 0)),
			),
		[sections, filters],
	);
	// Subir/bajar y reordenar solo tienen sentido con todas las secciones a la vista y en el orden del cliente.
	const filtering = searchTerm.trim().length > 0 || !!(filters.availability || filters.view || filters.products);
	const canReorder = canEditCatalog && sections.length > 1 && !filtering;
	// Subir o bajar con secciones ocultas movería contra una que no se ve.
	const canMove = canReorder && !byAbc && sections.length === allSections.length;
	const openMenu = (section: any) => handleOpenMenu(section, canMove, kind);

	const renderSection = (item: any) => (
		<SectionItem kind={kind} section={item} colors={colors} navigation={navigation} onOpenMenu={openMenu} isMoving={movingSectionId === item.id} />
	);
	const refreshControl = <RefreshControl refreshing={loadings.refresh} onRefresh={handleRefresh} colors={[colors.businessBg]} />;
	const empty =
		loadings.fetch && !loadings.refresh ? (
			<View style={styles.loaderContainer}>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		) : (
			<EmptyState isFiltering={filtering} colors={colors} />
		);

	return (
		<>
			<View
				style={[
					styles.subHeaderContainer,
					{
						borderBottomColor: colors.borderLight,
					},
				]}
			>
				<View style={styles.searchRow}>
					<FilterButton groups={filterGroups} values={filters} onChange={setFilters} />
					<View style={styles.searchField}>
						<SearchInput
							value={searchTerm}
							onChangeText={setSearchTerm}
							onSearch={handleSearch}
							onClear={handleClearSearch}
							colors={colors}
							placeholder="Buscar sección"
						/>
					</View>
					{canReorder && (
						<TouchableOpacity
							style={styles.orderButton}
							activeOpacity={0.8}
							accessibilityLabel="Ordenar secciones"
							onPress={() => navigation.navigate("SectionsOrder")}
						>
							<Ionicons name="swap-vertical" size={28} color={colors.businessBg} />
						</TouchableOpacity>
					)}
				</View>
			</View>

			{byAbc ? (
				<AlphabeticalList
					items={visible}
					getName={(s) => s.name}
					getKey={(s) => s.id}
					// Pocas secciones por negocio: con A–Z la tira de letras aparece desde 2.
					minIndexItems={2}
					contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
					renderItem={renderSection}
					refreshControl={refreshControl}
					ListEmptyComponent={empty}
				/>
			) : (
				<FlatList
					data={visible}
					keyExtractor={(item) => item.id}
					contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
					renderItem={({ item }) => renderSection(item)}
					refreshControl={refreshControl}
					ListEmptyComponent={empty}
				/>
			)}

			{canEditCatalog && (
			<FloatingButton
				label="Nueva Sección"
				iconName="add"
				onPress={() =>
					navigation.navigate("SectionForm", {
						title: "Nueva Sección",
						kind,
					})
				}
			/>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	subHeaderContainer: {
		paddingTop: Spacing.md,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.xs,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	searchRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
	},
	searchField: { flex: 1 },
	orderButton: {
		width: 44,
		height: 48,
		alignItems: "center",
		justifyContent: "center",
	},
	listContent: {
		paddingTop: Spacing.xs,
		flexGrow: 1,
	},
	loaderContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		minHeight: 200,
	},
});
