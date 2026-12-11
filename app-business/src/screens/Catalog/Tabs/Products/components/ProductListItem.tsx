import React, { useEffect, useState } from "react";
import { StyleSheet, View, TouchableOpacity, Image } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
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
		const [imageFailed, setImageFailed] = useState(false);
		// Si cambia la foto, vuelve a intentar cargarla.
		useEffect(() => setImageFailed(false), [item.imageUrl]);
		const hasImage = !!item.imageUrl?.trim();
		const dimmed = isDimmed(item, role)
			? { opacity: DIMMED_OPACITY }
			: null;

		return (
			// La opacidad va en un View aparte: TouchableOpacity solo lee la de su style al montarse
			// y no se entera si cambia después (p. ej. al pausar el producto).
			<View style={dimmed}>
			<TouchableOpacity
				style={[
					styles.listProductCard,
					{
						backgroundColor: colors.surfaceLight,
						borderBottomWidth: 1,
						borderBottomColor: colors.borderLight,
					},
				]}
				activeOpacity={0.7}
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

				{/* Imagen a la derecha, estirada al alto de la fila; sin imagen el texto usa todo el ancho. */}
				{hasImage && (
					<View
						style={[
							styles.listImage,
							{ backgroundColor: colors.borderLight },
						]}
					>
						{imageFailed ? (
							<Ionicons
								name="fast-food-outline"
								size={32}
								color={colors.textSecondaryLight}
							/>
						) : (
							<Image
								source={{ uri: item.imageUrl }}
								style={StyleSheet.absoluteFill}
								resizeMode="cover"
								onError={() => setImageFailed(true)}
							/>
						)}
					</View>
				)}
			</TouchableOpacity>
			</View>
		);
	},
);

const styles = StyleSheet.create({
	// Fila estilo menú: texto a la izquierda (título, precio, descripción) e imagen a la derecha
	// que se estira al alto de la fila (alignItems: stretch).
	listProductCard: {
		paddingVertical: Spacing.md,
		flexDirection: "row",
		alignItems: "stretch",
		gap: Spacing.md,
	},
	listProductInfo: {
		flex: 1,
		gap: 2,
		justifyContent: "center",
	},
	productName: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.semibold,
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
	listImage: {
		width: 96,
		minHeight: 96,
		borderRadius: BorderRadius.md,
		overflow: "hidden",
		justifyContent: "center",
		alignItems: "center",
	},
});

ProductListItem.displayName = "ProductListItem";
