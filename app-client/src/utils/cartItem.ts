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
	note = "",
): CartItem => ({
	lineId: cartLineId(product.id, modifiers, note),
	productId: product.id,
	productName: product.name,
	productPrice: product.price,
	quantity,
	kind: product.kind,
	modifiers,
	note: note.trim() || undefined,
	// Tope efectivo de la línea: el del negocio y el inventario disponible (el servidor revisa lo mismo).
	maxPerOrder: effectiveMax(product),
	imageUrl: product.imageUrl,
	showImage: product.showImage,
	durationMinutes: product.durationMinutes,
	isEstimate: product.priceType === "estimated",
});
