import React, { memo } from "react";
import { StyleSheet, View, TouchableOpacity } from "react-native";
import { CatalogCard } from "@coco/shared/components/CatalogCard";
import { Text } from "@coco/shared/components/Typography";
import { MaterialIcons } from "@expo/vector-icons";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { ProductCrossSellItem } from "@coco/shared/core/entities";
import { RolesApp } from "@coco/shared/constants";

interface CrossSellListItemProps {
	item: ProductCrossSellItem;
	colors: any;
	showImage?: boolean;
	onPress: () => void;
	onAdd?: () => void;
	showAddButton?: boolean;
	role?: RolesApp;
}

export const CrossSellListItem = memo(
	({
		item,
		colors,
		onPress,
		showImage = true,
		showAddButton = false,
		onAdd = () => {},
		role,
	}: CrossSellListItemProps) => {
		// 💰 Si hay un precio de sobreescritura lo usamos, si no, el normal
		const finalPrice = item.overridePrice ?? item.normalPrice;

		return (
			<CatalogCard
				layout="list"
				image={showImage ? { uri: item.imageUrl, icon: "fast-food-outline" } : undefined}
				imageOverlay={
					showAddButton ? (
						<TouchableOpacity
							style={[styles.addBtn, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}
							activeOpacity={0.7}
							onPress={onAdd}
						>
							<MaterialIcons name="shopping-cart" size={14} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					) : undefined
				}
				onPress={onPress}
			>
				{/* 📝 Información del Producto Cruzado (Izquierda) */}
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
							MXN${finalPrice.toFixed(2)}
						</Text>

						{!item.isAvailable && (
							<Text
								style={{
									color: colors.error,
									fontSize: FontSize.sm,
									fontWeight: FontWeight.medium,
								}}
							>
								{role === "client" && "• Agotado"}
								{role === "business" && "• Pausado"}
							</Text>
						)}
					</View>

					<Text
						style={[
							styles.productDesc,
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
	addBtn: {
		position: "absolute",
		bottom: 6,
		right: 6,
		width: 30,
		height: 30,
		borderRadius: 8,
		justifyContent: "center",
		alignItems: "center",
		borderWidth: 1,
	},
});

CrossSellListItem.displayName = "CrossSellListItem";
