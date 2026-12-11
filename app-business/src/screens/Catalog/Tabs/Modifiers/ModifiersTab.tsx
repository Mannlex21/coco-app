import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { useCallback } from "react";
import {
	ActivityIndicator,
	FlatList,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { EmptyState, FloatingButton, SearchInput } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useDialog } from "@coco/shared/providers";
import { useModifiers, type CatalogModifier } from "@coco/shared/hooks/supabase/useModifiers";

// Catálogo de todos los modificadores del negocio. Se agregan a los grupos desde el grupo.
export const ModifiersTab = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);
	const { showDialog } = useDialog();
	const canEdit = usePermission("catalog_edit");
	const { modifiers, loading, searchTerm, setSearchTerm, refetch, deleteModifier } =
		useModifiers();

	// Al volver de crear o editar un modificador la lista se actualiza.
	useFocusEffect(
		useCallback(() => {
			refetch(searchTerm);
			// eslint-disable-next-line react-hooks/exhaustive-deps
		}, [refetch]),
	);

	const edit = (m: CatalogModifier) =>
		navigation.navigate("ModifierForm", { modifier: m, onModifierSaved: () => refetch(searchTerm) });

	const confirmDelete = (m: CatalogModifier) =>
		showDialog({
			title: "Eliminar modificador",
			message:
				m.groups.length > 0
					? `«${m.name}» se quitará también de ${m.groups.length === 1 ? "su grupo" : `sus ${m.groups.length} grupos`}. ¿Eliminarlo?`
					: `¿Eliminar «${m.name}»?`,
			type: "options",
			intent: "warning",
			confirmText: "Eliminar",
			onConfirm: async () => {
				try {
					await deleteModifier(m.id);
				} catch {
					showDialog({
						title: "Error",
						message: "No se pudo eliminar el modificador.",
						intent: "error",
					});
				}
			},
		});

	return (
		<>
			<View style={[styles.subHeader, { borderBottomColor: colors.borderLight }]}>
				<SearchInput
					value={searchTerm}
					onChangeText={setSearchTerm}
					onSearch={() => refetch(searchTerm)}
					onClear={() => {
						setSearchTerm("");
						refetch("");
					}}
					colors={colors}
					placeholder="Buscar modificador"
				/>
			</View>

			<FlatList
				data={modifiers}
				keyExtractor={(m) => m.id}
				contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
				renderItem={({ item }) => (
					<View style={{ opacity: item.isAvailable ? 1 : 0.5 }}>
						<TouchableOpacity
							style={[styles.row, { borderBottomColor: colors.borderLight }]}
							activeOpacity={0.7}
							onPress={() => edit(item)}
						>
							<View style={{ flex: 1, gap: 2 }}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
									{item.name}
								</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{item.extraPrice ? `+MXN$${item.extraPrice.toFixed(2)}` : "Sin costo extra"}
									{item.isAvailable ? "" : " · Pausado"}
								</Text>
								<Text
									style={{
										color: item.groups.length ? colors.textSecondaryLight : colors.warning,
										fontSize: FontSize.sm,
									}}
									numberOfLines={1}
								>
									{item.groups.length ? item.groups.map((g) => g.name).join(", ") : "Sin grupo"}
								</Text>
							</View>
							{canEdit && (
								<TouchableOpacity
									onPress={() => confirmDelete(item)}
									hitSlop={10}
									accessibilityLabel={`Eliminar ${item.name}`}
								>
									<Ionicons name="trash-outline" size={22} color={colors.textSecondaryLight} />
								</TouchableOpacity>
							)}
						</TouchableOpacity>
					</View>
				)}
				ListEmptyComponent={
					loading ? (
						<View style={styles.loader}>
							<ActivityIndicator size="large" color={colors.businessBg} />
						</View>
					) : (
						<EmptyState isFiltering={searchTerm.trim().length > 0} colors={colors} />
					)
				}
			/>

			{canEdit && (
				<FloatingButton
					label="Nuevo Modificador"
					iconName="add"
					onPress={() =>
						navigation.navigate("ModifierForm", { onModifierSaved: () => refetch(searchTerm) })
					}
				/>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	subHeader: {
		paddingTop: Spacing.md,
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	list: { },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	loader: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 200 },
});
