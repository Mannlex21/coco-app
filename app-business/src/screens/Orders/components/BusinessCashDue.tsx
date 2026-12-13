import { useMemo } from "react";
import { CashDueCard, type CashGroup } from "@coco/shared/components/CashDueCard";
import { useOrders } from "@coco/shared/hooks/supabase/useOrders";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { cashDueFromDriver, shortOrderId } from "@/screens/Orders/orderUi";

/** Efectivo que los repartidores independientes aún deben entregar al negocio (Inicio e Historial de Pedidos). */
export const BusinessCashDue = () => {
	const orders = useOrderStore((state) => state.orders);
	const { confirmCash } = useOrders();
	const canAdvance = usePermission("orders_advance");

	const groups = useMemo(() => {
		const byDriver = new Map<string, CashGroup>();
		for (const order of orders) {
			const due = cashDueFromDriver(order);
			if (due <= 0 || !order.driverId) continue;
			const group = byDriver.get(order.driverId) ?? {
				id: order.driverId,
				title: order.driverName || "Repartidor",
				lines: [],
			};
			group.lines.push({
				id: order.id,
				label: `#${shortOrderId(order.id)} · ${order.clientName}`,
				amount: due,
				state: order.cashReportOpenAt ? "review" : order.cashHandedAt ? "awaiting" : "todo",
			});
			byDriver.set(order.driverId, group);
		}
		return [...byDriver.values()];
	}, [orders]);

	return (
		<CashDueCard
			groups={groups}
			title="Efectivo por recibir"
			actionLabel="Recibí el efectivo"
			// El negocio puede confirmar aunque el repartidor no lo haya marcado; solo lo "en revisión" queda fuera.
			selectable={(line) => canAdvance && line.state !== "review"}
			todoNote="Aún no lo marca como entregado"
			onSubmit={confirmCash}
		/>
	);
};
