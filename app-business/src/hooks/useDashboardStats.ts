import { useMemo } from "react";
import type { Order } from "@coco/shared/core/entities";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { ORDER_TABS } from "@/screens/Orders/orderUi";

const TOP_PRODUCTS = 3;

// Venta del negocio: el subtotal, más el envío cuando lo entregó un repartidor
// propio. Si lo tomó un independiente, el envío es del repartidor.
const saleOf = (o: Order) =>
	o.subtotal + (o.driverType === "business" ? o.deliveryCost : 0);

const isActive = ORDER_TABS.find((t) => t.id === "active")!.matches;

const startOfDay = (d: Date) =>
	new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Calcula las métricas del dashboard a partir de los pedidos del store
// (últimos 200 del negocio activo, mantenidos al día por useOrdersRealtime).
// Ventas = pedidos entregados según saleOf.
export const useDashboardStats = () => {
	const orders = useOrderStore((state) => state.orders);

	return useMemo(() => {
		const now = new Date();
		const today = startOfDay(now).getTime();
		const weekStart = today - ((now.getDay() + 6) % 7) * 86_400_000; // lunes
		const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
		const prevMonthStart = new Date(
			now.getFullYear(),
			now.getMonth() - 1,
			1,
		);

		let salesToday = 0;
		let ordersToday = 0;
		let salesWeek = 0;
		let salesMonth = 0;
		let deliveredMonth = 0;
		let deliveredPrevMonth = 0;
		let cancelledMonth = 0;
		let pendingCount = 0;
		let activeCount = 0;
		let nextExpiry: Date | undefined;
		const productCounts = new Map<
			string,
			{ name: string; count: number }
		>();

		for (const o of orders) {
			const created = o.createdAt.getTime();
			if (o.status === "pending") {
				pendingCount++;
				if (o.expiresAt && (!nextExpiry || o.expiresAt < nextExpiry)) {
					nextExpiry = o.expiresAt;
				}
			} else if (isActive(o)) {
				activeCount++;
			}
			if (o.status !== "cancelled" && created >= today) ordersToday++;

			if (o.status === "cancelled") {
				if (created >= monthStart.getTime()) cancelledMonth++;
				continue;
			}
			if (o.status !== "delivered") continue;

			const when = (o.deliveredAt ?? o.createdAt).getTime();
			if (when >= today) salesToday += saleOf(o);
			if (when >= weekStart) salesWeek += saleOf(o);
			if (when >= monthStart.getTime()) {
				salesMonth += saleOf(o);
				deliveredMonth++;
				for (const item of o.items) {
					const entry = productCounts.get(item.productId) ?? {
						name: item.productName,
						count: 0,
					};
					entry.count += item.quantity;
					productCounts.set(item.productId, entry);
				}
			} else if (when >= prevMonthStart.getTime()) {
				deliveredPrevMonth++;
			}
		}

		const monthChange =
			deliveredPrevMonth > 0
				? Math.round(
						((deliveredMonth - deliveredPrevMonth) /
							deliveredPrevMonth) *
							100,
					)
				: null;

		const topProducts = [...productCounts.values()]
			.sort((a, b) => b.count - a.count)
			.slice(0, TOP_PRODUCTS);

		const averageTicket =
			deliveredMonth > 0 ? salesMonth / deliveredMonth : 0;

		return {
			pendingCount,
			activeCount,
			nextExpiry,
			averageTicket,
			salesToday,
			ordersToday,
			salesWeek,
			salesMonth,
			deliveredMonth,
			cancelledMonth,
			monthChange,
			topProducts,
		};
	}, [orders]);
};
