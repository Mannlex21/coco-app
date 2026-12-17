import { useCallback } from "react";
import { useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers";

/**
 * Agrega un artículo a su lista (productos o citas). Si esa lista es de otro negocio, pide confirmar antes de
 * reemplazarla; la otra lista no se toca. `onDone` se llama cuando el artículo ya quedó agregado.
 */
export const useAddToCart = (businessId: string) => {
	const addToCart = useAppStore((s) => s.addToCart);
	const { showDialog } = useDialog();

	return useCallback(
		(item: CartItem, onDone?: () => void) => {
			const state = useAppStore.getState();
			const service = item.kind === "service";
			const list = service ? state.serviceCart : state.cart;
			const listBusiness = service ? state.serviceBusinessId : state.cartBusinessId;
			const commit = () => {
				addToCart(item, businessId);
				onDone?.();
			};
			if (list.length === 0 || listBusiness === businessId) return commit();
			showDialog({
				title: service ? "¿Cambiar de negocio para tu cita?" : "¿Empezar un carrito nuevo?",
				message: service
					? "Tienes servicios por agendar de otro negocio. Solo se agenda con un negocio a la vez."
					: "Tu carrito tiene artículos de otro negocio. Solo se puede pedir a un negocio a la vez.",
				type: "options",
				confirmText: "Vaciar y agregar",
				intent: "warning",
				onConfirm: commit,
			});
		},
		[addToCart, businessId, showDialog],
	);
};
