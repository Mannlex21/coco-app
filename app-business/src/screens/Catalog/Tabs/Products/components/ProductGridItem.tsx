import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { CatalogCard } from "@coco/shared/components/CatalogCard";
import { Text } from "@coco/shared/components/Typography";
import { MaterialIcons } from "@expo/vector-icons";
import {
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
	const dimmed = isDimmed(item, role) ? { opacity: DIMMED_OPACITY } : null;

	return (
		// La opacidad va en un View aparte: TouchableOpacity solo lee la de su style al montarse
		// y no se entera si cambia después (p. ej. al pausar el producto).
		<View style={[styles.gridProductCard, { width: `${100 / columns}%` }, dimmed]}>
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
			style={styles.card}
		>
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
		</CatalogCard>
		</View>
	);
};

const styles = StyleSheet.create({
	gridProductCard: {
		// El ancho (100 / columnas) va en línea; el relleno lateral hace de separación entre tarjetas.
		paddingHorizontal: Spacing.xs,
		marginBottom: Spacing.sm,
	},
	// La tarjeta llena el alto del renglón: las de una misma fila quedan parejas.
	card: { flex: 1, marginBottom: 0 },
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
	gridProductInfo: { gap: 2 },
	gridProductName: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
	},
	priceRow: {
		flexDirection: "row",
		alignItems: "center",
		flexWrap: "wrap",
		gap: 4,
	},
	gridProductPrice: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
	},
	gridProductDesc: {
		fontSize: FontSize.sm,
	},
});
