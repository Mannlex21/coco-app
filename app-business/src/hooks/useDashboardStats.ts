import { useMemo } from "react";
import type { Order } from "@coco/shared/core/entities";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { ORDER_TABS } from "@/screens/Orders/orderUi";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { zonedDayStart, zonedMonthStart, zonedWeekday } from "@coco/shared/utils/calendar";

const TOP_PRODUCTS = 3;

// Venta del negocio: el subtotal, más el envío cuando lo entregó un repartidor
// propio. Si lo tomó un independiente, el envío es del repartidor.
const saleOf = (o: Order) =>
	o.subtotal + (o.driverType === "business" ? o.deliveryCost : 0);

const isActive = ORDER_TABS.find((t) => t.id === "active")!.matches;

// Calcula las métricas del dashboard a partir de los pedidos del store
// (últimos 200 del negocio activo, mantenidos al día por useOrdersRealtime).
// Ventas = pedidos entregados según saleOf.
export const useDashboardStats = () => {
	const orders = useOrderStore((state) => state.orders);
	// Hoy, la semana y el mes cuentan desde la medianoche del negocio, no la del teléfono.
	const timezone = useBusinessTimezone();
	// Con citas y productos, «Por aceptar» y «En curso» son de pedidos: las citas se ven en su pestaña Agenda.
	const agendaApart = useAppStore((state) => {
		const modes = state.activeBusiness?.fulfillmentModes ?? [];
		return modes.includes("service") && modes.length > 1;
	});

	return useMemo(() => {
		const now = new Date();
		const today = zonedDayStart(now, timezone);
		const weekStart = today - ((zonedWeekday(now, timezone) + 6) % 7) * 86_400_000; // lunes
		const monthStart = zonedMonthStart(now, timezone);
		const prevMonthStart = zonedMonthStart(now, timezone, 1);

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
			const counts = !(agendaApart && o.fulfillment === "service");
			if (counts && o.status === "pending") {
				pendingCount++;
				if (o.expiresAt && !o.proposedFor && (!nextExpiry || o.expiresAt < nextExpiry)) {
					nextExpiry = o.expiresAt;
				}
			} else if (counts && isActive(o)) {
				activeCount++;
			}
			if (o.status !== "cancelled" && created >= today) ordersToday++;

			if (o.status === "cancelled") {
				if (created >= monthStart) cancelledMonth++;
				continue;
			}
			if (o.status !== "delivered") continue;

			const when = (o.deliveredAt ?? o.createdAt).getTime();
			if (when >= today) salesToday += saleOf(o);
			if (when >= weekStart) salesWeek += saleOf(o);
			if (when >= monthStart) {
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
			} else if (when >= prevMonthStart) {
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
	}, [orders, timezone, agendaApart]);
};
