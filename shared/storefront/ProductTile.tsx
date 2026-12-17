import { useState } from "react";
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
	/** Sin `onAdd` la tarjeta no lleva control de carrito (vista previa del negocio). */
	onAdd?: () => void;
	onStepUp?: () => void;
	onStepDown?: () => void;
	/** Tarjeta grande a todo lo ancho (negocios con pocos productos): imagen apaisada. */
	big?: boolean;
}

/**
 * Tarjeta de producto para las secciones en cuadrícula, al estilo Uber Eats: imagen redondeada arriba con el «+»
 * encima y, debajo, nombre (1 línea), precio y descripción (hasta 2 líneas) sin marco. Todas las tarjetas miden
 * lo mismo, con o sin imagen o descripción: sin imagen se muestra un relleno gris con un ícono de producto, y el texto
 * reserva siempre sus líneas. El motivo de bloqueo (agotado, pausado…) va como etiqueta sobre la imagen.
 */
export const ProductTile = ({ product, blocked, quantity = 0, onOpen, onAdd, onStepUp, onStepDown, big }: Props) => {
	const { colors } = useTheme();
	const shown = displayPrice(product);
	const step = amountLabel(product.saleUnit, product.unitStep);
	// URL cuya imagen no cargó: se muestra el relleno gris en vez de un cuadro en blanco.
	const [failedImage, setFailedImage] = useState<string | null>(null);
	const showSale = product.compareAtPrice != null && product.compareAtPrice > shown.price;

	const control =
		blocked || !onAdd ? null : quantity > 0 && productHasOptions(product) ? (
			// Con extras no se suma aquí: tocar abre el detalle para elegir otra variante.
			<TouchableOpacity
				onPress={onAdd}
				hitSlop={8}
				accessibilityLabel={`${quantity} en el carrito. Agregar otra variante de ${product.name}`}
				style={[styles.plus, controlShadow(colors), { backgroundColor: colors.clientBg, borderColor: colors.clientBg }]}
			>
				<Text style={[styles.stepQty, { color: colors.textOnPrimary }]}>{quantity}</Text>
			</TouchableOpacity>
		) : quantity > 0 ? (
			<View style={[styles.stepper, controlShadow(colors), { backgroundColor: colors.clientBg }]}>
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
				style={[styles.plus, controlShadow(colors), { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
			>
				<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
			</TouchableOpacity>
		);

	return (
		<TouchableOpacity style={[styles.tile, { opacity: blocked ? 0.55 : 1 }]} onPress={onOpen} activeOpacity={0.8}>
			<View style={[styles.imageBox, big && styles.imageBig, { backgroundColor: colors.inputBg }]}>
				{product.imageUrl && product.imageUrl !== failedImage ? (
					<Image source={{ uri: product.imageUrl }} style={styles.image} onError={() => setFailedImage(product.imageUrl ?? null)} />
				) : (
					<View style={styles.placeholder}>
						<Ionicons name="cube-outline" size={40} color={colors.textSecondaryLight} />
					</View>
				)}
				{!!control && <View style={styles.controlOnImage}>{control}</View>}
				{!!blocked && (
					<View style={[styles.blockedBadge, { backgroundColor: colors.surfaceLight }]}>
						<Text style={[styles.blocked, { color: colors.error }]} numberOfLines={1}>
							{blocked}
						</Text>
					</View>
				)}
			</View>
			<View style={styles.body}>
				<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{product.name}
				</Text>
				<View style={styles.priceRow}>
					<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
						{shown.from ? "Desde " : ""}
						{formatMoney(shown.price)}
						{step ? ` / ${step}` : ""}
					</Text>
					{showSale && (
						<Text style={[styles.compare, { color: colors.error }]}>{formatMoney(product.compareAtPrice!)}</Text>
					)}
				</View>
				<Text style={[styles.description, { color: colors.textSecondaryLight }]} numberOfLines={2}>
					{product.description ?? ""}
				</Text>
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	tile: { flex: 1 },
	imageBox: { width: "100%", aspectRatio: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	imageBig: { aspectRatio: 16 / 10 },
	image: { width: "100%", height: "100%" },
	placeholder: { flex: 1, alignItems: "center", justifyContent: "center" },
	controlOnImage: { position: "absolute", right: 5, bottom: 5 },
	body: { paddingTop: Spacing.sm },
	name: { fontSize: FontSize.md, lineHeight: 18, height: 18, fontWeight: FontWeight.semibold },
	priceRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, height: 20 },
	price: { fontSize: FontSize.md, lineHeight: 18, fontWeight: FontWeight.bold },
	compare: { fontSize: FontSize.sm, textDecorationLine: "line-through" },
	description: { fontSize: FontSize.sm, lineHeight: 17, height: 34 },
	blockedBadge: { position: "absolute", left: Spacing.sm, top: Spacing.sm, maxWidth: "80%", paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.sm },
	blocked: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	plus: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
	stepper: { flexDirection: "row", alignItems: "center", height: 36, borderRadius: 18, paddingHorizontal: Spacing.xs },
	stepBtn: { width: 28, height: 36, alignItems: "center", justifyContent: "center" },
	stepQty: { minWidth: 18, textAlign: "center", fontWeight: FontWeight.bold },
});
