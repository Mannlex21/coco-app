import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProductDetailView } from "@coco/shared/storefront/ProductDetailView";
import { useProductSelection } from "@coco/shared/storefront/useProductSelection";
import type { CatalogProduct } from "@/hooks/useBusinessCatalog";
import { useAddToCart } from "@/hooks/useAddToCart";
import { useProductDetail } from "@/hooks/useProductDetail";
import { toCartItem } from "@/utils/cartItem";
import { formatMoney } from "@/utils/orderUi";
import { productBlockReason } from "@/utils/productAvailability";

interface RouteParams {
	business: Business;
	productId: string;
}

/** Página de un producto: la vista compartida (foto, datos, opciones, nota, recomendados) más cantidad y «Agregar al carrito». */
export const ProductDetailScreen = () => {
	const navigation = useNavigation<any>();
	const { business, productId } = useRoute<any>().params as RouteParams;
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { product, crossSells, loading, error } = useProductDetail(productId);
	const addToCart = useAddToCart(business.id);
	const selection = useProductSelection(product);

	const [quantity, setQuantity] = useState(1);
	// Recomendados que ya se agregaron desde esta página (para mostrar la palomita).
	const [added, setAdded] = useState<string[]>([]);

	const goBack = () => navigation.goBack();

	const openSuggested = (p: CatalogProduct) => navigation.push("ProductDetail", { business, productId: p.id });

	// «+» de un recomendado: sin opciones se agrega directo; con opciones se abre su página para elegirlas.
	const quickAdd = (p: CatalogProduct) => {
		if (p.groups.length > 0) return openSuggested(p);
		addToCart(toCartItem(p), () => setAdded((prev) => (prev.includes(p.id) ? prev : [...prev, p.id])));
	};

	let footer = null;
	if (product) {
		const blocked = productBlockReason(business, product);
		const unit = product.price + selection.modifiers.reduce((s, m) => s + m.price, 0);
		// 99 es el tope de la plataforma cuando el negocio no fija uno; el inventario también limita.
		const maxQty = Math.min(product.maxPerOrder ?? 99, product.stock ?? 99);
		const canAdd = !blocked && !selection.missing;
		const submit = () => addToCart(toCartItem(product, quantity, selection.modifiers, selection.note), goBack);

		footer = (
			<View
				style={[
					styles.footer,
					{
						backgroundColor: colors.surfaceLight,
						borderTopColor: colors.borderLight,
						paddingBottom: Math.max(insets.bottom, Spacing.md),
					},
				]}
			>
				{!!selection.missing && !blocked && (
					<Text style={{ color: colors.warning, fontSize: FontSize.xs, textAlign: "center" }}>
						Elige una opción en «{selection.missing.name}»
					</Text>
				)}
				<View style={styles.footerRow}>
					<View style={[styles.stepper, { backgroundColor: colors.inputBg }]}>
						<TouchableOpacity
							onPress={() => setQuantity((q) => Math.max(1, q - 1))}
							style={styles.stepBtn}
							hitSlop={6}
							accessibilityLabel="Quitar uno"
						>
							<Ionicons name="remove" size={20} color={colors.textPrimaryLight} />
						</TouchableOpacity>
						<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{quantity}</Text>
						<TouchableOpacity
							onPress={() => setQuantity((q) => Math.min(maxQty, q + 1))}
							style={styles.stepBtn}
							disabled={quantity >= maxQty}
							hitSlop={6}
							accessibilityLabel="Agregar uno"
						>
							<Ionicons
								name="add"
								size={20}
								color={quantity >= maxQty ? colors.borderLight : colors.textPrimaryLight}
							/>
						</TouchableOpacity>
					</View>
					<TouchableOpacity
						style={[styles.addBtn, { backgroundColor: colors.clientBg }, !canAdd && { opacity: 0.5 }]}
						onPress={submit}
						disabled={!canAdd}
						activeOpacity={0.8}
					>
						<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold, fontSize: FontSize.md }}>
							{blocked ?? `Agregar ${quantity} al carrito · ${formatMoney(unit * quantity)}`}
						</Text>
					</TouchableOpacity>
				</View>
			</View>
		);
	}

	return (
		<ProductDetailView
			business={business}
			product={product}
			crossSells={crossSells}
			loading={loading}
			error={error}
			selection={selection}
			onBack={goBack}
			onOpenSuggested={openSuggested}
			onQuickAdd={quickAdd}
			added={added}
			footer={footer}
		/>
	);
};

const styles = StyleSheet.create({
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.xs },
	footerRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	stepper: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xs },
	stepBtn: { padding: Spacing.xs },
	qty: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, minWidth: 24, textAlign: "center" },
	addBtn: { flex: 1, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
});
