import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { amountLabel, displayPrice } from "@coco/shared/core/productOptions";
import { controlShadow } from "./controlShadow";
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
}

/**
 * Producto de una sección en lista: texto a la izquierda (nombre de 1 línea, precio y descripción de hasta 2 líneas), imagen y
 * botón «+» a la derecha. Todas las filas miden lo mismo, con o sin imagen o descripción.
 */
export const ProductRow = ({ product: item, blocked, quantity = 0, onOpen, onAdd, onStepUp, onStepDown }: Props) => {
	const { colors } = useTheme();
	const shown = displayPrice(item);
	const step = amountLabel(item.saleUnit, item.unitStep);
	return (
		<TouchableOpacity
			style={[styles.row, { borderColor: colors.borderLight, opacity: blocked ? 0.55 : 1 }]}
			onPress={onOpen}
			activeOpacity={0.7}
		>
			<View style={styles.text}>
				<Text style={[styles.pname, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{item.name}
				</Text>
				<View style={styles.priceRow}>
					<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
						{shown.from ? "Desde " : ""}
						{formatMoney(shown.price)}
						{step ? ` / ${step}` : ""}
					</Text>
					{item.compareAtPrice != null && item.compareAtPrice > shown.price && (
						<Text style={{ color: colors.error, textDecorationLine: "line-through", fontSize: FontSize.sm }}>
							{formatMoney(item.compareAtPrice)}
						</Text>
					)}
					{!!blocked && (
						<Text style={{ color: colors.error, fontSize: FontSize.xs, fontWeight: FontWeight.semibold, flexShrink: 1 }} numberOfLines={1}>
							{blocked}
						</Text>
					)}
				</View>
				{!!item.description && (
					<Text style={[styles.description, { color: colors.textSecondaryLight }]} numberOfLines={2}>
						{item.description}
					</Text>
				)}
			</View>
			{/* Con imagen: bloque de ancho fijo estirado al alto de la fila; sin imagen: solo el botón, centrado. */}
			<View style={item.imageUrl ? styles.mediaImage : styles.mediaPlain}>
				{!!item.imageUrl && <Image source={{ uri: item.imageUrl }} style={styles.thumb} />}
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
		paddingVertical: Spacing.md,
		height: ROW_HEIGHT,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	text: { flex: 1, overflow: "hidden" },
	pname: { fontSize: FontSize.md, lineHeight: 20, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "center", height: 20 },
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
