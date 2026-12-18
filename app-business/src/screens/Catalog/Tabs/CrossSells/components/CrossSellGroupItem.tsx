import React from "react";
import {
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { CrossSellListItem } from "./CrossSellListItem";
import { CrossSellGridItem } from "./CrossSellGridItem";
import { useAppStore } from "@coco/shared/hooks";
import { countOf } from "@coco/shared/utils/plural";

interface CrossSellGroupItemProps {
	group: any;
	colors: any;
	onOpenMenu: (group: any) => void;
}

export const CrossSellGroupItem = ({
	group,
	colors,
	onOpenMenu,
}: CrossSellGroupItemProps) => {
	const { user } = useAppStore();

	const isGrid =
		group.visualization_type === "grid" ||
		group.visualizationType === "grid";

	return (
		<View style={styles.groupContainer}>
			{/* CABECERA DEL GRUPO */}
			<View style={styles.groupHeader}>
				<View style={styles.headerText}>
					<Text style={[styles.groupTitle, { color: colors.textPrimaryLight }]} numberOfLines={1}>
						{group.name}
					</Text>
					<Text style={[styles.groupMeta, { color: group.isAvailable ? colors.textSecondaryLight : colors.warning }]}>
						{countOf(group.items?.length ?? 0, "producto")}
						{group.isAvailable ? "" : " · Oculto"}
					</Text>
				</View>
				<TouchableOpacity style={styles.menuIconButton} onPress={() => onOpenMenu(group)} accessibilityLabel={`Opciones de ${group.name}`}>
					<Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			</View>

			{/* CONTENEDOR DE PRODUCTOS SUGERIDOS */}
			<View
				style={
					isGrid
						? styles.gridProductsContainer
						: styles.listProductsContainer
				}
			>
				{group.items && group.items.length > 0 ? (
					isGrid ? (
						/* 1️⃣ Extraemos el ScrollView fuera del map */
						<ScrollView
							horizontal
							showsHorizontalScrollIndicator={false}
							contentContainerStyle={
								styles.horizontalScrollContainer
							}
						>
							{group.items.map((item: any) => (
								<CrossSellGridItem
									key={item.id}
									item={item}
									colors={colors}
									onPress={() => onOpenMenu(item)}
									role={user?.role}
								/>
							))}
						</ScrollView>
					) : (
						/* 2️⃣ Mapeo limpio para cuando es una lista vertical */
						group.items.map((item: any) => (
							<CrossSellListItem
								key={item.id}
								item={item}
								colors={colors}
								onPress={() => onOpenMenu(item)}
								role={user?.role}
							/>
						))
					)
				) : (
					/* ESTADO VACÍO */
					<View
						style={[
							styles.emptyProductsContainer,
							{ borderBottomColor: colors.borderLight },
						]}
					>
						<Ionicons
							name="basket-outline"
							size={22}
							color={colors.textSecondaryLight}
							style={{ marginBottom: 4 }}
						/>
						<Text
							style={[
								styles.emptyProductsText,
								{ color: colors.textSecondaryLight },
							]}
						>
							No hay productos vinculados en este grupo
						</Text>
					</View>
				)}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	groupContainer: {
		marginBottom: Spacing.md,
	},
	groupHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: Spacing.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		marginTop: Spacing.xs,
	},
	headerText: { flex: 1 },
	groupTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
	groupMeta: {
		fontSize: FontSize.sm,
	},
	menuIconButton: {
		padding: Spacing.xs,
	},
	gridProductsContainer: {
		/* Eliminamos flexWrap y flexDirection para que el ScrollView horizontal funcione libre */
		paddingVertical: Spacing.xs,
	},
	listProductsContainer: {
		paddingHorizontal: Spacing.md,
	},
	emptyProductsContainer: {
		paddingVertical: 20,
		alignItems: "center",
		justifyContent: "center",
		width: "100%",
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	emptyProductsText: {
		fontSize: FontSize.sm,
		textAlign: "center",
	},
	horizontalScrollContainer: {
		paddingHorizontal: Spacing.md,
		gap: Spacing.md,
	},
});
