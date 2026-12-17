import { useState } from "react";
import { StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { TABLET_FONT_SCALE, useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { amountLabel, displayPrice } from "@coco/shared/core/productOptions";
import { controlShadow } from "./controlShadow";
import { ProductImage } from "./ProductImage";
import { formatMoney } from "./format";
import { productHasOptions, type CatalogProduct } from "./useBusinessCatalog";

interface Props {
	product: CatalogProduct;
	/** Motivo por el que no se puede pedir (pausado, agotado…); null si sí. */
	blocked: string | null;
	quantity?: number;
	onOpen: () => void;
	/** Sin `onAdd` la fila no lleva control de carrito (vista previa del negocio). */
	onAdd?: () => void;
	onStepUp?: () => void;
	onStepDown?: () => void;
	/** Dentro de una columna: el margen lo pone la celda. */
	inCell?: boolean;
}

/**
 * Producto de una sección en lista, en tarjeta como las de negocios: texto a la izquierda (nombre de 1 línea, precio y descripción de hasta 2 líneas), imagen y
 * botón «+» a la derecha. Todas las filas miden lo mismo, con o sin imagen o descripción.
 */
export const ProductRow = ({ product: item, blocked, quantity = 0, onOpen, onAdd, onStepUp, onStepDown, inCell }: Props) => {
	const { colors } = useTheme();
	const shown = displayPrice(item);
	const textScale = useWindowDimensions().fontScale * (useIsTablet() ? TABLET_FONT_SCALE : 1);
	const step = amountLabel(item.saleUnit, item.unitStep);
	const showSale = item.compareAtPrice != null && item.compareAtPrice > shown.price;
	// Si el precio tachado (o el aviso) no cabe al lado, baja de línea y la descripción le cede una.
	const [priceHeight, setPriceHeight] = useState(0);
	const wrapped = priceHeight > 30 * textScale;
	return (
		<TouchableOpacity
			style={[styles.row, inCell && styles.inCell, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight, opacity: blocked ? 0.55 : 1 }]}
			onPress={onOpen}
			activeOpacity={0.7}
		>
			<View style={styles.text}>
				<Text style={[styles.pname, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{item.name}
				</Text>
				<View style={styles.priceRow} onLayout={(e) => setPriceHeight(e.nativeEvent.layout.height)}>
					<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
						{shown.from ? "Desde " : ""}
						{formatMoney(shown.price)}
						{step ? ` / ${step}` : ""}
					</Text>
					{showSale && (
						<Text style={{ color: colors.error, textDecorationLine: "line-through", fontSize: FontSize.sm }}>
							{formatMoney(item.compareAtPrice!)}
						</Text>
					)}
					{!!blocked && (
						<Text style={{ color: colors.error, fontSize: FontSize.xs, fontWeight: FontWeight.semibold, flexShrink: 1 }} numberOfLines={1}>
							{blocked}
						</Text>
					)}
				</View>
				{!!item.description && (
					<Text style={[styles.description, { color: colors.textSecondaryLight }]} numberOfLines={wrapped ? 1 : 2}>
						{item.description}
					</Text>
				)}
			</View>
			{/* Con imagen: bloque de ancho fijo estirado al alto de la fila; sin imagen: solo el botón, centrado. */}
			<View style={item.imageUrl ? styles.mediaImage : styles.mediaPlain}>
				{!!item.imageUrl && <ProductImage uri={item.imageUrl} style={styles.thumb} iconSize={32} />}
				{!blocked &&
					!!onAdd &&
					(quantity > 0 && productHasOptions(item) ? (
						// Con extras no se suma aquí: tocar abre el detalle para elegir otra variante.
						<TouchableOpacity
							onPress={onAdd}
							hitSlop={8}
							style={[styles.plus, item.imageUrl ? styles.plusOnImage : null, controlShadow(colors), { backgroundColor: colors.clientBg, borderColor: colors.clientBg }]}
							accessibilityLabel={`${quantity} en el carrito. Agregar otra variante de ${item.name}`}
						>
							<Text style={[styles.stepQty, { color: colors.textOnPrimary }]}>{quantity}</Text>
						</TouchableOpacity>
					) : quantity > 0 ? (
						<View style={[styles.stepper, item.imageUrl ? styles.plusOnImage : null, controlShadow(colors), { backgroundColor: colors.clientBg }]}>
							<TouchableOpacity onPress={onStepDown} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Quitar uno de ${item.name}`}>
								<Ionicons name="remove" size={20} color={colors.textOnPrimary} />
							</TouchableOpacity>
							<Text style={[styles.stepQty, { color: colors.textOnPrimary }]}>{quantity}</Text>
							<TouchableOpacity onPress={onStepUp} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Agregar otro ${item.name}`}>
								<Ionicons name="add" size={20} color={colors.textOnPrimary} />
							</TouchableOpacity>
						</View>
					) : (
						<TouchableOpacity
							onPress={onAdd}
							style={[
								styles.plus,
								item.imageUrl ? styles.plusOnImage : null,
								controlShadow(colors),
								{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
							]}
							hitSlop={8}
							accessibilityLabel={`Agregar ${item.name}`}
						>
							<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					))}
			</View>
		</TouchableOpacity>
	);
};

// Alto fijo de la fila: imagen cuadrada + margen. El texto (nombre, precio, 2 líneas de descripción) cabe en la imagen.
const IMAGE_SIZE = 96;
const ROW_HEIGHT = IMAGE_SIZE + Spacing.md * 2;

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		gap: Spacing.md,
		marginHorizontal: Spacing.lg,
		marginVertical: Spacing.xs,
		padding: Spacing.md,
		height: ROW_HEIGHT,
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: BorderRadius.lg,
	},
	inCell: { marginHorizontal: 0, marginVertical: 0 },
	text: { flex: 1, overflow: "hidden" },
	pname: { fontSize: FontSize.md, lineHeight: 20, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", flexWrap: "wrap", columnGap: Spacing.sm, alignItems: "center", minHeight: 20 },
	price: { fontSize: FontSize.md, lineHeight: 20, fontWeight: FontWeight.bold },
	description: { fontSize: FontSize.sm, lineHeight: 17 },
	mediaImage: { width: IMAGE_SIZE, height: IMAGE_SIZE },
	mediaPlain: { justifyContent: "center" },
	thumb: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: BorderRadius.md },
	// Mismas medidas que el «+» redondo de ProductTile.
	plus: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
	plusOnImage: { position: "absolute", right: 5, bottom: 5 },
	stepper: { flexDirection: "row", alignItems: "center", height: 36, borderRadius: 18, paddingHorizontal: Spacing.xs },
	stepBtn: { width: 28, height: 36, alignItems: "center", justifyContent: "center" },
	stepQty: { minWidth: 18, textAlign: "center", fontWeight: FontWeight.bold },
});
