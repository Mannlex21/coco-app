import {
	ActivityIndicator,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ProductListItem } from "@/screens/Catalog/Tabs/Products/components/ProductListItem";
import { ProductGridItem } from "@/screens/Catalog/Tabs/Products/components/ProductGridItem";
import { useAppStore } from "@coco/shared/hooks";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { countOf } from "@coco/shared/utils/plural";

interface SectionItemProps {
	kind: "product" | "service";
	section: any;
	colors: any;
	navigation: any;
	onOpenMenu: (section: any) => void;
	isMoving: boolean;
}

export const SectionItem = ({
	kind,
	section,
	colors,
	navigation,
	onOpenMenu,
	isMoving,
}: SectionItemProps) => {
	const { user, appRole } = useAppStore();
	const isGrid = section.visualizationType === "grid";
	// En tablet la lista va en dos columnas.
	const half = useIsTablet() ? styles.half : undefined;

	const onPressItem = (productId: string) => {
		navigation.navigate("ProductForm", {
			productId,
			returnScreen: "SectionsTab",
		});
	};

	return (
		<View style={styles.sectionContainer}>
			<View style={styles.sectionHeader}>
				<View style={styles.headerText}>
				<Text style={[styles.sectionTitle, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{section.name}
				</Text>
				{section.description ? (
					<Text style={[styles.sectionDesc, { color: colors.textSecondaryLight }]} numberOfLines={2}>
						{section.description}
					</Text>
				) : null}
				<Text style={[styles.sectionDesc, { color: colors.textSecondaryLight }]}>
					{countOf(section.products?.length ?? 0, kind === "service" ? "servicio" : "producto")}
				</Text>
				</View>
				<TouchableOpacity
						disabled={isMoving}
						style={[styles.menuIconButton, isMoving && { opacity: 0.5 }]}
						onPress={() => onOpenMenu(section)}
						accessibilityLabel={`Opciones de ${section.name}`}
					>
						{isMoving ? (
							<ActivityIndicator size="small" color={colors.businessBg} />
						) : (
							<Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondaryLight} />
						)}
					</TouchableOpacity>
			</View>

			<View
				style={
					isGrid
						? styles.gridProductsContainer
						: [styles.listProductsContainer, half && styles.columns]
				}
			>
				{section.products && section.products.length > 0 ? (
					section.products.map((product: any) =>
						isGrid ? (
							<ProductGridItem
								key={product.id}
								item={product}
								colors={colors}
								onPress={() => onPressItem(product.id)}
								role={appRole ?? user?.role}
							/>
						) : (
							<View key={product.id} style={half}>
								<ProductListItem
									item={product}
									colors={colors}
									onPress={() => onPressItem(product.id)}
									role={appRole ?? user?.role}
								/>
							</View>
						),
					)
				) : (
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
							{kind === "service" ? "No hay servicios en esta sección" : "No hay productos en esta sección"}
						</Text>
					</View>
				)}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	sectionContainer: {
		marginBottom: Spacing.md,
	},
	sectionHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: Spacing.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		marginTop: Spacing.xs,
	},
	headerText: { flex: 1 },
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
	sectionDesc: {
		fontSize: FontSize.sm,
	},
	menuIconButton: {
		padding: Spacing.xs,
	},
	gridProductsContainer: {
		flexDirection: "row",
		flexWrap: "wrap",
		paddingHorizontal: Spacing.md - Spacing.xs, // el resto lo pone el relleno lateral de cada tarjeta
	},
	listProductsContainer: {
		paddingHorizontal: Spacing.md,
	},
	columns: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
	half: { width: "49.5%" },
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
});
