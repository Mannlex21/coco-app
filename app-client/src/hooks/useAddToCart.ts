import { useCallback } from "react";
import { useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers";

/**
 * Agrega un artículo al carrito del negocio. Si el carrito es de otro negocio, o mezcla productos con citas,
 * pide confirmar antes de vaciarlo. `onDone` se llama cuando el artículo ya quedó agregado.
 */
export const useAddToCart = (businessId: string) => {
	const addToCart = useAppStore((s) => s.addToCart);
	const { showDialog } = useDialog();

	return useCallback(
		(item: CartItem, onDone?: () => void) => {
			const { cart, cartBusinessId } = useAppStore.getState();
			const differs =
				cart.length > 0 &&
				(cartBusinessId !== businessId || cart.some((c) => c.kind !== item.kind));
			const commit = () => {
				addToCart(item, businessId);
				onDone?.();
			};
			if (!differs) return commit();
			showDialog({
				title: "¿Empezar un carrito nuevo?",
				message:
					cartBusinessId !== businessId
						? "Tu carrito tiene artículos de otro negocio. Solo se puede pedir a un negocio a la vez."
						: "Los productos y las citas se piden por separado. Tu carrito actual se vaciará.",
				type: "options",
				confirmText: "Vaciar y agregar",
				intent: "warning",
				onConfirm: commit,
			});
		},
		[addToCart, businessId, showDialog],
	);
};
