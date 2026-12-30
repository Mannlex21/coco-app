import { StyleSheet, View } from "react-native";
import type { Business } from "@coco/shared/core/entities";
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
				topInset={0}
			/>
		</View>
	);
};

