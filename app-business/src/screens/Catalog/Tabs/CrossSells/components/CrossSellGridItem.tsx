import React from "react";
import { StyleSheet, View, TouchableOpacity } from "react-native";
import { CatalogCard } from "@coco/shared/components/CatalogCard";
import { Text } from "@coco/shared/components/Typography";
import { MaterialIcons } from "@expo/vector-icons";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { RolesApp } from "@coco/shared/constants";
import { ProductCrossSellItem } from "@coco/shared/core/entities";

interface CrossSellGridItemProps {
	item: ProductCrossSellItem;
	colors: any;
	onPress: () => void;
	onAdd?: () => void;
	showAddButton?: boolean;
	role?: RolesApp;
}

export const CrossSellGridItem = React.memo(
	({
		item,
		colors,
		onPress,
		showAddButton = false,
		onAdd = () => {},
		role,
	}: CrossSellGridItemProps) => {
		// 💰 Manejo de precios combo/normal
		const finalPrice = item.overridePrice ?? item.normalPrice;

		return (
			<CatalogCard
				layout="cover"
				image={{ uri: item.imageUrl, icon: "fast-food-outline" }}
				imageOverlay={
					showAddButton ? (
						<TouchableOpacity
							style={[styles.addBtn, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}
							activeOpacity={0.7}
							onPress={onAdd}
						>
							<MaterialIcons name="shopping-cart" size={16} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					) : undefined
				}
				onPress={onPress}
				style={styles.gridProductCard}
			>
				<View style={styles.gridProductInfo}>
					<Text
						style={[
							styles.gridProductName,
							{ color: colors.textPrimaryLight },
						]}
						numberOfLines={1}
					>
						{item.name}
					</Text>

					<View style={styles.priceRow}>
						<Text
							style={[
								styles.gridProductPrice,
								{ color: colors.textSecondaryLight },
							]}
						>
							MXN${finalPrice.toFixed(2)}{" "}
						</Text>

						{!item.isAvailable && (
							<Text
								style={{
									color: colors.error,
									fontSize: FontSize.xs,
									fontWeight: FontWeight.medium,
								}}
								numberOfLines={1}
							>
								{role === "client" && "• Agotado"}
								{role === "business" && "• Pausado"}
							</Text>
						)}
					</View>

					<Text
						style={[
							styles.gridProductDesc,
							{ color: colors.textSecondaryLight },
						]}
						numberOfLines={2}
					>
						{"Producto sugerido para venta cruzada"}
					</Text>
				</View>
			</CatalogCard>
		);
	},
);

const styles = StyleSheet.create({
	gridProductCard: {
		width: 160,
	},
	addBtn: {
		position: "absolute",
		bottom: 10,
		right: 10,
		width: 32,
		height: 32,
		borderRadius: 8,
		justifyContent: "center",
		alignItems: "center",
		borderWidth: 1,
	},
	gridProductInfo: {
		gap: 2,
	},
	gridProductName: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
	},
	priceRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
	gridProductPrice: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
	},
	gridProductDesc: {
		fontSize: FontSize.sm,
		marginTop: 1,
	},
});

CrossSellGridItem.displayName = "CrossSellGridItem";
