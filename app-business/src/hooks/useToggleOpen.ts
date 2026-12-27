import { useBusiness } from "@coco/shared/hooks/supabase";
import { useDialog } from "@coco/shared/providers/DialogContext";
import type { Business } from "@coco/shared/core/entities";
import { useConfirmClose } from "@/hooks/useConfirmClose";
import { canOpenBusiness, cannotOpenReason } from "@/utils/businessStatus";

/** Abrir o cerrar el negocio desde su interruptor (Inicio y la cabecera del negocio), con las mismas reglas. */
export const useToggleOpen = () => {
	const { showDialog } = useDialog();
	const { toggleBusinessStatus, loadings } = useBusiness();
	const confirmClose = useConfirmClose();

	return (business: Business) => {
		if (loadings.toggle) return;
		if (!canOpenBusiness(business.status)) {
			return showDialog({ title: "Negocio no disponible", message: cannotOpenReason(business.status), intent: "error" });
		}
		confirmClose(business, async () => {
			try {
				await toggleBusinessStatus(business.id, business.isOpen);
			} catch (error) {
				console.log("Error", error);
				showDialog({ title: "Error", message: "No se pudo cambiar el estado del negocio.", intent: "error" });
			}
		});
	};
};
