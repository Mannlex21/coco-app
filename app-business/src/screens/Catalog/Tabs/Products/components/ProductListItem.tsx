import React from "react";
import { StyleSheet, View } from "react-native";
import { CatalogCard } from "@coco/shared/components/CatalogCard";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { Product } from "@coco/shared/core/entities";
import { RolesApp } from "@coco/shared/constants";
import { isSoldOut } from "@coco/shared/hooks/supabase/useProduct";
import {
	CompareAtPrice,
	DIMMED_OPACITY,
	isDimmed,
	ProductStatus,
	ProductTagsLine,
} from "./ProductBadges";

interface ProductListItemProps {
	item: Product;
	colors: any;
	onPress: () => void;
	onLongPress?: () => void;
	role?: RolesApp;
}

export const ProductListItem = React.memo(
	({ item, colors, onPress, onLongPress, role }: ProductListItemProps) => {
		const dimmed = isDimmed(item, role)
			? { opacity: DIMMED_OPACITY }
			: null;

		return (
			// La opacidad va en un View aparte: TouchableOpacity solo lee la de su style al montarse
			// y no se entera si cambia después (p. ej. al pausar el producto).
			<View style={dimmed}>
			<CatalogCard
				layout="list"
				image={{ uri: item.imageUrl, icon: "fast-food-outline" }}
				onPress={onPress}
				onLongPress={onLongPress}
			>
				{/* Información del Producto (Izquierda) */}
				<View style={styles.listProductInfo}>
					<Text
						style={[
							styles.productName,
							{ color: colors.textPrimaryLight },
						]}
						numberOfLines={2}
					>
						{item.name}
					</Text>

					<View style={styles.priceRow}>
						<Text
							style={[
								styles.productPrice,
								{ color: colors.textPrimaryLight },
							]}
						>
							MXN${item.price?.toFixed(2) || "0.00"}
						</Text>
						<CompareAtPrice item={item} colors={colors} />

						{isSoldOut(item) && role === "business" && (
							<Text
								style={{
									color: colors.warning,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.medium,
								}}
							>
								• Agotado hoy
							</Text>
						)}
						<ProductStatus
							item={item}
							colors={colors}
							role={role}
						/>
					</View>

					<Text
						style={[
							styles.productDesc,
							{ color: colors.textSecondaryLight },
						]}
						numberOfLines={2}
					>
						{item.description || "Sin descripción asignada"}
					</Text>

					<ProductTagsLine item={item} colors={colors} />
				</View>
			</CatalogCard>
			</View>
		);
	},
);

const styles = StyleSheet.create({
	listProductInfo: {
		gap: 2,
	},
	productName: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
	},
	priceRow: {
		flexDirection: "row",
		alignItems: "center",
		flexWrap: "wrap",
		gap: 6,
		marginVertical: 2,
	},
	productPrice: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
	},
	productDesc: {
		fontSize: FontSize.sm,
		marginTop: 2,
	},
});

ProductListItem.displayName = "ProductListItem";
