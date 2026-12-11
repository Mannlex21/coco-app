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
	FloatingButton,
	SearchInput,
	EmptyState,
} from "@coco/shared/components";

export const SectionsTab = () => {
	const canEditCatalog = usePermission("catalog_edit");
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);

	const {
		sections,

		handleRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
		movingSectionId,
		loadings,
	} = useSectionsTab();

	// Reordenar un resultado filtrado dañaría el orden de las demás secciones.
	const canReorder =
		canEditCatalog && sections.length > 1 && searchTerm.trim().length === 0;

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

			<FlatList
				data={sections}
				keyExtractor={(item) => item.id}
				contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
				renderItem={({ item }) => (
					<SectionItem
						section={item}
						colors={colors}
						navigation={navigation}
						onOpenMenu={handleOpenMenu}
						isMoving={movingSectionId === item.id}
					/>
				)}
				refreshControl={
					<RefreshControl
						refreshing={loadings.refresh}
						onRefresh={handleRefresh}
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
			/>

			{canEditCatalog && (
			<FloatingButton
				label="Nueva Sección"
				iconName="add"
				onPress={() =>
					navigation.navigate("SectionForm", {
						title: "Nueva Sección",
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
