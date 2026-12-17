import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useDialog } from "@coco/shared/providers/DialogContext";
import type { Business } from "@coco/shared/core/entities";
import { countOf } from "@coco/shared/utils/plural";

/**
 * Cerrar el negocio cancela los pedidos de envío y recoger que siguen sin aceptar (la base lo hace;
 * las citas y los encargos no se tocan). Antes de cerrar se avisa cuántos hay en cola y se pide confirmación.
 * Abrir, o cerrar sin pedidos en cola, ejecuta `proceed` directo.
 */
export const useConfirmClose = () => {
	const { showDialog } = useDialog();
	const orders = useOrderStore((state) => state.orders);

	return (business: Business, proceed: () => void | Promise<void>) => {
		const queued = business.isOpen
			? orders.filter(
					(o) =>
						o.businessId === business.id &&
						o.status === "pending" &&
						o.fulfillment !== "service" &&
						!o.scheduledFor,
				).length
			: 0;
		if (queued === 0) {
			proceed();
			return;
		}
		showDialog({
			title: "Hay pedidos en cola",
			message: `Tienes ${countOf(queued, "pedido")} sin aceptar. Si cierras el negocio se cancelarán y se avisará a los clientes. ¿Quieres cerrar?`,
			type: "options",
			confirmText: "Cerrar y cancelar",
			cancelText: "Seguir abierto",
			intent: "warning",
			onConfirm: () => {
				proceed();
			},
		});
	};
};
