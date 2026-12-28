import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useHasPreorders } from "@/hooks/useHasPreorders";

/** Qué pestañas ve quien está dentro y sus contadores: lo usan la barra de abajo y la de arriba. */
export const useBusinessTabs = () => {
	// Solo citas: la Agenda ocupa el botón de Pedidos. Productos con citas o con encargos: la Agenda tiene su propia pestaña.
	const hasService = useAppStore((s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false);
	const hasProducts = useAppStore((s) => s.activeBusiness?.fulfillmentModes.some((m) => m !== "service") ?? true);
	const hasPreorders = useHasPreorders();
	const agendaTab = hasProducts && (hasService || hasPreorders);
	const onlyAgenda = hasService && !hasProducts;
	const canOrders = usePermission("orders_view");
	const canCatalog = usePermission("catalog_view");
	const pendingCount = useOrderStore(
		// Los encargos se quedan también en Pedidos; las citas solo se cuentan en la Agenda.
		(s) => s.orders.filter((o) => o.status === "pending" && (!agendaTab || o.fulfillment !== "service")).length,
	);
	const pendingAppointments = useOrderStore(
		(s) => s.orders.filter((o) => o.status === "pending" && o.fulfillment === "service").length,
	);
	return { agendaTab, onlyAgenda, canOrders, canCatalog, pendingCount, pendingAppointments };
};
