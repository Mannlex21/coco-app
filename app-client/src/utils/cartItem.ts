import { cartLineId, type CartItem, type CartItemModifier } from "@coco/shared/hooks/useAppStore";
import type { Product } from "@coco/shared/core/entities";

const effectiveMax = (p: Product): number | null => {
	const caps = [p.maxPerOrder, p.stock].filter((n): n is number => n !== null);
	return caps.length ? Math.min(...caps) : null;
};

export const toCartItem = (
	product: Product,
	quantity = 1,
	modifiers: CartItemModifier[] = [],
): CartItem => ({
	lineId: cartLineId(product.id, modifiers),
	productId: product.id,
	productName: product.name,
	productPrice: product.price,
	quantity,
	kind: product.kind,
	modifiers,
	// Tope efectivo de la línea: el del negocio y el inventario disponible (el servidor revisa lo mismo).
	maxPerOrder: effectiveMax(product),
	imageUrl: product.imageUrl,
	durationMinutes: product.durationMinutes,
	isEstimate: product.priceType === "estimated",
});
