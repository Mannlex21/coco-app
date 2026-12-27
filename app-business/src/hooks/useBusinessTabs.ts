import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";

/** Qué pestañas ve quien está dentro y sus contadores: lo usan la barra de abajo y la de arriba. */
export const useBusinessTabs = () => {
	// Solo citas: la Agenda ocupa el botón de Pedidos. Citas y productos: la Agenda tiene su propia pestaña.
	const hasService = useAppStore((s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false);
	const hasProducts = useAppStore((s) => s.activeBusiness?.fulfillmentModes.some((m) => m !== "service") ?? true);
	const agendaTab = hasService && hasProducts;
	const onlyAgenda = hasService && !hasProducts;
	const canOrders = usePermission("orders_view");
	const canCatalog = usePermission("catalog_view");
	const pendingCount = useOrderStore(
		(s) => s.orders.filter((o) => o.status === "pending" && (!agendaTab || o.fulfillment !== "service")).length,
	);
	const pendingAppointments = useOrderStore(
		(s) => s.orders.filter((o) => o.status === "pending" && o.fulfillment === "service").length,
	);
	return { agendaTab, onlyAgenda, canOrders, canCatalog, pendingCount, pendingAppointments };
};
