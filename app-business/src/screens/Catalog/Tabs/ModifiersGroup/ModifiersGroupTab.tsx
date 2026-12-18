import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import React, { useMemo, useState } from "react";
import { useProductStore } from "@coco/shared/hooks";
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
import { ModifierGroupListItem } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierGroupListItem";
import { useModifiersGroupTab } from "@/hooks/useModifiersGroupTab";
import { useAppStore } from "@coco/shared/hooks";

export const ModifiersGroupTab = () => {
	const canEditCatalog = usePermission("catalog_edit");
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);
	const { user } = useAppStore();

	const {
		modifierGroups,
		loadings,
		onRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
	} = useModifiersGroupTab();

	const [filters, setFilters] = useState<FilterValues>({});
	const products = useProductStore((s) => s.products || []);
	const filterGroups: FilterGroup[] = [
		{ key: "availability", title: "Disponibilidad", options: [{ value: "available", label: "Disponibles" }, { value: "paused", label: "Pausados" }] },
		{ key: "usage", title: "Uso", options: [{ value: "used", label: "En uso" }, { value: "unused", label: "Sin usar" }] },
	];
	const visible = useMemo(() => {
		const used = new Set(products.flatMap((p) => p.modifierGroupIds));
		return modifierGroups.filter(
			(g) =>
				(!filters.availability || (filters.availability === "available") === g.isAvailable) &&
				(!filters.usage || (filters.usage === "used") === used.has(g.id)),
		);
	}, [modifierGroups, products, filters]);

	return (
		<>
			<View
				style={[
					styles.subHeaderContainer,
					{ borderBottomColor: colors.borderLight },
				]}
			>
				<View style={styles.searchRow}>
					<FilterButton groups={filterGroups} values={filters} onChange={setFilters} />
					<View style={styles.searchFlex}>
						<SearchInput
							value={searchTerm}
							onChangeText={setSearchTerm}
							onSearch={handleSearch}
							onClear={handleClearSearch}
							colors={colors}
							placeholder="Buscar grupo de modificadores"
						/>
					</View>
				</View>
			</View>

			<AlphabeticalList
				items={visible}
				getName={(g) => g.internalName || g.name}
				getKey={(g) => g.id}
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
				renderItem={(item) => (
					<ModifierGroupListItem
						item={item}
						colors={colors}
						onPress={() => handleOpenMenu(item)}
						role={user?.role}
					/>
				)}
			/>

			{canEditCatalog && (
			<FloatingButton
				label="Nuevo Grupo"
				iconName="add"
				onPress={() =>
					navigation.navigate("ModifierGroupForm", {
						title: "Nuevo Grupo de Modificadores",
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
	},
	loaderContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		minHeight: 200,
	},
});
