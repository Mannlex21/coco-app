import { cartLineId, type CartItem, type CartItemModifier } from "@coco/shared/hooks/useAppStore";
import type { Product } from "@coco/shared/core/entities";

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
	maxPerOrder: product.maxPerOrder,
	imageUrl: product.imageUrl,
	durationMinutes: product.durationMinutes,
	isEstimate: product.priceType === "estimated",
});
