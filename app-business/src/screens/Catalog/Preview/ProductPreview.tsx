import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProductDetailView } from "@coco/shared/storefront/ProductDetailView";
import type { CatalogProduct } from "@coco/shared/storefront/useBusinessCatalog";
import { useProductDetail } from "@coco/shared/storefront/useProductDetail";
import { useProductSelection } from "@coco/shared/storefront/useProductSelection";

interface Props {
	business: Business;
	productId: string;
	onBack: () => void;
	/** Abre otro producto (los recomendados por ventas cruzadas). */
	onOpen: (p: CatalogProduct) => void;
}

/**
 * Página de un producto tal como la ve el cliente (misma vista que app-clientes: opciones, instrucciones
 * especiales y ventas cruzadas), pero sin cantidad ni botones de carrito.
 */
export const ProductPreview = ({ business, productId, onBack, onOpen }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { product, crossSells, loading, error } = useProductDetail(productId);
	const selection = useProductSelection(product);

	return (
		<View style={StyleSheet.absoluteFill}>
			<ProductDetailView
				business={business}
				product={product}
				crossSells={crossSells}
				loading={loading}
				error={error}
				selection={selection}
				onBack={onBack}
				onOpenSuggested={onOpen}
			/>
			<View
				pointerEvents="none"
				style={[styles.badge, { top: insets.top + Spacing.sm + 6, backgroundColor: colors.scrim }]}
			>
				<Text style={{ color: colors.textOnPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>
					Vista previa
				</Text>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	badge: {
		position: "absolute",
		right: Spacing.md,
		paddingHorizontal: Spacing.sm,
		paddingVertical: 4,
		borderRadius: BorderRadius.md,
	},
});
