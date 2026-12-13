import { useMemo } from "react";
import { CashDueCard, type CashGroup } from "@coco/shared/components/CashDueCard";
import { useDriverActions } from "@/hooks/useDriverActions";
import { useDriverStore } from "@/hooks/useDriverStore";
import { cashToBusiness, owesCash, shortOrderId } from "@/utils/orderUi";

/** Efectivo que el repartidor independiente aún debe llevarle a cada negocio (Inicio e Historial de Pedidos). */
export const DriverCashDue = () => {
	const orders = useDriverStore((state) => state.orders);
	const { handCash } = useDriverActions();

	const groups = useMemo(() => {
		const byBusiness = new Map<string, CashGroup>();
		for (const order of orders) {
			if (!owesCash(order)) continue;
			const group = byBusiness.get(order.businessId) ?? {
				id: order.businessId,
				title: order.businessName,
				lines: [],
			};
			group.lines.push({
				id: order.id,
				label: `#${shortOrderId(order.id)} · ${order.clientName}`,
				amount: cashToBusiness(order),
				state: order.cashReportOpenAt ? "review" : order.cashHandedAt ? "awaiting" : "todo",
			});
			byBusiness.set(order.businessId, group);
		}
		return [...byBusiness.values()];
	}, [orders]);

	return (
		<CashDueCard
			groups={groups}
			title="Efectivo por entregar"
			actionLabel="Ya entregué el efectivo"
			selectable={(line) => line.state === "todo"}
			singleGroup
			onSubmit={handCash}
		/>
	);
};
