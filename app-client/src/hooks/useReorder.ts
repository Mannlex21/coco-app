import { useState } from "react";
import type { Order, OrderItem } from "@coco/shared/core/entities";
import { isVariantOrderable } from "@coco/shared/core/productOptions";
import { useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { isOrderable, PRODUCT_SELECT, toCatalogProduct, type CatalogProduct, type ProductRow } from "@coco/shared/storefront/useBusinessCatalog";
import { useNavigation } from "@react-navigation/native";
import { toCartItem } from "@/utils/cartItem";

/** Se puede repetir un pedido a un negocio que ya terminó (las citas se agendan de nuevo en su tienda). */
export const canReorder = (order: Order) =>
	order.kind === "business" && order.fulfillment !== "service" && (order.status === "delivered" || order.status === "cancelled");

/** La línea de un pedido anterior con los precios de HOY, o null si ya no se puede pedir igual. */
const cartItemFrom = (item: OrderItem, product: CatalogProduct): CartItem | null => {
	// Un archivo adjunto hay que elegirlo de nuevo en la página del producto.
	if (!isOrderable(product) || product.kind === "service" || (product.attachmentKind && product.attachmentRequired)) return null;
	const variant = product.variants.find((v) => v.id === item.variantId) ?? null;
	if (product.variants.length && (!variant || !isVariantOrderable(variant))) return null;
	// El pedido guarda los extras por nombre y grupo (los de antes, solo por nombre).
	const modifiers = [];
	const left = [...item.modifiers];
	for (const group of product.groups) {
		let picked = 0;
		for (const choice of group.choices) {
			const i = left.findIndex((m) => m.name === choice.name && (!m.groupId || m.groupId === group.id));
			if (i < 0 || picked >= group.maxSelectable) continue;
			left.splice(i, 1);
			picked++;
			modifiers.push({ optionId: choice.id, groupId: group.id, name: choice.name, price: choice.extraPrice ?? 0 });
		}
		if (picked < group.minSelectable) return null;
	}
	if (left.length) return null;
	const line = toCartItem(product, item.quantity, modifiers, item.note ?? "", variant);
	return { ...line, quantity: Math.min(line.quantity, line.maxPerOrder ?? line.quantity) };
};

/** «Volver a pedir»: arma el carrito con lo que aún se vende de un pedido anterior y lo abre. */
export const useReorder = () => {
	const supabase = useSupabaseContext();
	const navigation = useNavigation<any>();
	const { showDialog } = useDialog();
	const [busy, setBusy] = useState(false);

	const reorder = async (order: Order) => {
		setBusy(true);
		try {
			const { data, error } = await supabase
				.from("products")
				.select(PRODUCT_SELECT)
				.eq("business_id", order.businessId)
				.in("id", order.items.map((i) => i.productId));
			if (error) throw error;
			const products = new Map((data as unknown as ProductRow[]).map((p) => [p.id, toCatalogProduct(p)]));
			const lines: CartItem[] = [];
			const missing: string[] = [];
			for (const item of order.items) {
				const product = products.get(item.productId);
				const line = product && cartItemFrom(item, product);
				if (line && line.quantity > 0) lines.push(line);
				else missing.push(item.productName);
			}
			if (!lines.length) {
				return showDialog({
					title: "No se puede repetir",
					message: "Estos productos ya no están disponibles como los pediste. Revisa el menú del negocio.",
					intent: "warning",
				});
			}
			const fill = () => {
				const state = useAppStore.getState();
				state.clearCart("product");
				lines.forEach((line) => state.addToCart(line, order.businessId));
				navigation.navigate("Cart");
				if (missing.length) {
					showDialog({
						title: "Faltan productos",
						message: `Ya no se pueden pedir igual: ${missing.join(", ")}. El resto está en tu carrito.`,
						intent: "warning",
					});
				}
			};
			if (!useAppStore.getState().cart.length) return fill();
			showDialog({
				title: "¿Reemplazar tu carrito?",
				message: "Se vaciará lo que tienes ahora y quedará este pedido.",
				type: "options",
				confirmText: "Reemplazar",
				intent: "warning",
				onConfirm: fill,
			});
		} catch (err) {
			console.error("Error al repetir el pedido:", err);
			showDialog({ title: "No se pudo", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};

	return { reorder, busy };
};
