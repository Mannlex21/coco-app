import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import React, { useEffect, useState } from "react";
import {
	StyleSheet,
	View,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { MaterialIcons, Ionicons } from "@expo/vector-icons";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { RolesApp } from "@coco/shared/constants";
import { isSoldOut } from "@coco/shared/hooks/supabase/useProduct";
import {
	CompareAtPrice,
	DIMMED_OPACITY,
	isDimmed,
	ProductStatus,
	ProductTagsLine,
} from "./ProductBadges";

interface ProductGridItemProps {
	item: any;
	colors: any;
	onPress: () => void;
	onAdd?: () => void;
	showAddButton?: boolean;
	role?: RolesApp;
}

export const ProductGridItem = ({
	item,
	colors,
	onPress,
	showAddButton = false,
	onAdd = () => {},
	role,
}: ProductGridItemProps) => {
	const columns = useGridColumns();
	const [imageFailed, setImageFailed] = useState(false);
	// Si cambia la foto, vuelve a intentar cargarla.
	useEffect(() => setImageFailed(false), [item.imageUrl]);
	const hasImage = !imageFailed && item.imageUrl && item.imageUrl.trim() !== "";
	const dimmed = isDimmed(item, role) ? { opacity: DIMMED_OPACITY } : null;

	return (
		// La opacidad va en un View aparte: TouchableOpacity solo lee la de su style al montarse
		// y no se entera si cambia después (p. ej. al pausar el producto).
		<View style={[styles.gridProductCard, { width: `${100 / columns}%` }, dimmed]}>
		<TouchableOpacity activeOpacity={0.8} onPress={onPress}>
			{/* 🖼️ ÁREA DE IMAGEN */}
			<View style={styles.imageWrapper}>
				{hasImage ? (
					<Image
						source={{ uri: item.imageUrl }}
						style={[styles.gridProductImage, { backgroundColor: colors.borderLight }]}
						resizeMode="cover"
						onError={() => setImageFailed(true)}
					/>
				) : (
					<View
						style={[
							styles.gridProductImagePlaceholder,
							{ backgroundColor: colors.borderLight },
						]}
					>
						<Ionicons
							name="fast-food-outline"
							size={44}
							color={colors.textSecondaryLight}
						/>
					</View>
				)}

				{showAddButton && (
					<TouchableOpacity
						style={[
							styles.addBtn,
							{
								borderColor: colors.borderLight,
								backgroundColor: colors.surfaceLight,
							},
						]}
						activeOpacity={0.7}
						onPress={onAdd}
					>
						<MaterialIcons
							name="shopping-cart"
							size={16}
							color={colors.textPrimaryLight}
						/>
					</TouchableOpacity>
				)}
			</View>

			{/* 📝 ÁREA DE INFORMACIÓN (Debajo de la imagen sin paddings forzados) */}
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
						MXN${item.price?.toFixed(2) || "0.00"}
					</Text>
					<CompareAtPrice
						item={item}
						colors={colors}
						size={FontSize.xs}
					/>

					{isSoldOut(item) && role === "business" && (
						<Text
							style={{
								color: colors.warning,
								fontSize: FontSize.xs,
								fontWeight: FontWeight.medium,
							}}
							numberOfLines={1}
						>
							• Agotado hoy
						</Text>
					)}

					<ProductStatus item={item} colors={colors} role={role} size={FontSize.xs} />
				</View>

				<ProductTagsLine item={item} colors={colors} />

				<Text
					style={[
						styles.gridProductDesc,
						{ color: colors.textSecondaryLight },
					]}
					numberOfLines={2}
				>
					{item.description || "Sin descripción asignada"}
				</Text>
			</View>
		</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	gridProductCard: {
		// El ancho (100 / columnas) va en línea; el relleno lateral hace de separación entre tarjetas.
		paddingHorizontal: Spacing.xs,
		marginBottom: Spacing.lg,
		paddingVertical: Spacing.md,
	},
	imageWrapper: {
		position: "relative",
		width: "100%",
		height: 160,
		borderRadius: BorderRadius.xl,
		overflow: "hidden",
	},
	gridProductImage: {
		width: "100%",
		height: "100%",
	},
	gridProductImagePlaceholder: {
		width: "100%",
		height: "100%",
		justifyContent: "center",
		alignItems: "center",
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
		marginTop: Spacing.xs,
		gap: 1,
	},
	gridProductName: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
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
