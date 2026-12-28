import { cartLineId, type CartAttachment, type CartItem, type CartItemModifier } from "@coco/shared/hooks/useAppStore";
import { attachmentTitle, itemName } from "@coco/shared/core/productOptions";
import type { Product, ProductVariant } from "@coco/shared/core/entities";

const effectiveMax = (p: Product, variant?: ProductVariant | null): number | null => {
	const caps = [p.maxPerOrder, variant ? variant.stock : p.stock].filter((n): n is number => n !== null);
	return caps.length ? Math.min(...caps) : null;
};

/** Aviso cuando el carrito junta un encargo con cosas que se podrían recibir ya: todo se entrega en la fecha del encargo. */
export const mixedPreorderNote = (cart: CartItem[]) => {
	const later = cart.filter((i) => (i.leadTimeHours ?? 0) > 0);
	if (later.length === 0 || later.length === cart.length) return null;
	const names = [...new Set(later.map((i) => i.productName))].join(", ");
	return `Todo se entrega junto en la fecha del encargo (${names}). Si quieres lo demás hoy, pídelo por separado.`;
};

export const toCartItem = (
	product: Product,
	quantity = 1,
	modifiers: CartItemModifier[] = [],
	note = "",
	variant: ProductVariant | null = null,
	attachments: CartAttachment[] = [],
): CartItem => ({
	lineId: cartLineId(product.id, modifiers, note, variant?.id, attachments),
	productId: product.id,
	variantId: variant?.id,
	productName: itemName(product, variant),
	productPrice: variant?.price ?? product.price,
	// Una variante con precio propio no lleva mayoreo (lo mismo que aplica la base).
	priceTiers: variant?.price == null && product.priceTiers.length ? product.priceTiers : undefined,
	sale: product.saleUnit === "piece" ? undefined : { unit: product.saleUnit, step: product.unitStep },
	leadTimeHours: product.leadTimeHours,
	attachmentKind: product.attachmentKind,
	attachmentLabel: attachmentTitle(product),
	attachmentRequired: !!product.attachmentKind && product.attachmentRequired,
	attachments: attachments.length ? attachments : undefined,
	countBy: product.attachmentKind ? product.attachmentCount : undefined,
	quantity,
	kind: product.kind,
	modifiers,
	note: note.trim() || undefined,
	// Tope efectivo de la línea: el del negocio y el inventario disponible (el servidor revisa lo mismo).
	// Contando por archivo o página el tope general no alcanza (la base usa el mismo).
	maxPerOrder: effectiveMax(product, variant) ?? (product.attachmentKind && product.attachmentCount !== "manual" ? 999 : null),
	imageUrl: variant?.imageUrl ?? product.imageUrl,
	showImage: product.showImage,
	durationMinutes: product.durationMinutes,
	isEstimate: product.priceType === "estimated",
});
