import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "./format";
import type { CatalogProduct } from "./useBusinessCatalog";

interface Props {
	product: CatalogProduct;
	/** Motivo por el que no se puede pedir (pausado, agotado…); null si sí. */
	blocked: string | null;
	quantity?: number;
	onOpen: () => void;
	/** Sin `onAdd` la tarjeta no lleva control de carrito (vista previa del negocio). */
	onAdd?: () => void;
	onStepUp?: () => void;
	onStepDown?: () => void;
}

/** Tarjeta de producto para las secciones en cuadrícula: la imagen manda (estilo apps de comida a domicilio). */
export const ProductTile = ({ product, blocked, quantity = 0, onOpen, onAdd, onStepUp, onStepDown }: Props) => {
	const { colors } = useTheme();
	const hasImage = !!product.imageUrl;
	const showSale = product.compareAtPrice != null && product.compareAtPrice > product.price;

	const control =
		blocked || !onAdd ? null : quantity > 0 ? (
			<View style={[styles.stepper, { backgroundColor: colors.clientBg }]}>
				<TouchableOpacity onPress={onStepDown} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Quitar uno de ${product.name}`}>
					<Ionicons name="remove" size={20} color={colors.textOnPrimary} />
				</TouchableOpacity>
				<Text style={[styles.stepQty, { color: colors.textOnPrimary }]}>{quantity}</Text>
				<TouchableOpacity onPress={onStepUp} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Agregar otro ${product.name}`}>
					<Ionicons name="add" size={20} color={colors.textOnPrimary} />
				</TouchableOpacity>
			</View>
		) : (
			<TouchableOpacity
				onPress={onAdd}
				hitSlop={8}
				accessibilityLabel={`Agregar ${product.name}`}
				style={[styles.plus, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
			>
				<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
			</TouchableOpacity>
		);

	return (
		<TouchableOpacity
			style={[styles.tile, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight, opacity: blocked ? 0.55 : 1 }]}
			onPress={onOpen}
			activeOpacity={0.8}
		>
			{hasImage && (
				<View style={styles.imageBox}>
					<Image source={{ uri: product.imageUrl }} style={styles.image} />
					{!!control && <View style={styles.controlOnImage}>{control}</View>}
				</View>
			)}
			<View style={styles.body}>
				<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={2}>
					{product.name}
				</Text>
				<View style={styles.priceRow}>
					<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
						{product.priceType === "estimated" ? "Desde " : ""}
						{formatMoney(product.price)}
					</Text>
					{showSale && (
						<Text style={[styles.compare, { color: colors.textSecondaryLight }]}>{formatMoney(product.compareAtPrice!)}</Text>
					)}
				</View>
				{!!blocked && <Text style={[styles.blocked, { color: colors.error }]}>{blocked}</Text>}
				{!hasImage && !!control && <View style={styles.controlInline}>{control}</View>}
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	tile: { flex: 1, borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	imageBox: { width: "100%", aspectRatio: 1.15 },
	image: { width: "100%", height: "100%" },
	controlOnImage: { position: "absolute", right: Spacing.sm, bottom: Spacing.sm },
	controlInline: { alignItems: "flex-start", marginTop: Spacing.xs },
	body: { padding: Spacing.sm, gap: 2 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	priceRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, flexWrap: "wrap" },
	price: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	compare: { fontSize: FontSize.sm, textDecorationLine: "line-through" },
	blocked: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	plus: { width: 34, height: 34, borderRadius: BorderRadius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
	stepper: { flexDirection: "row", alignItems: "center", height: 34, borderRadius: BorderRadius.md },
	stepBtn: { width: 30, height: 34, alignItems: "center", justifyContent: "center" },
	stepQty: { minWidth: 18, textAlign: "center", fontWeight: FontWeight.bold },
});
