import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type { Order } from "@coco/shared/core/entities";
import { PAID_OR_CASH } from "@coco/shared/hooks/supabase/useOrders";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { fetchAllRows } from "@coco/shared/utils/fetchAllRows";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { ORDER_TABS } from "@/screens/Orders/orderUi";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { zonedDayStart, zonedMonthStart, zonedWeekday } from "@coco/shared/utils/calendar";

const TOP_PRODUCTS = 3;

type SaleOrder = Pick<Order, "id" | "status" | "fulfillment" | "createdAt" | "deliveredAt" | "subtotal" | "stampDiscount" | "deliveryCost" | "driverType"> & {
	items: Pick<Order["items"][number], "productId" | "productName" | "quantity">[];
};

// Entregados y cancelados desde el mes anterior. El store solo guarda los últimos 200 pedidos.
const useHistory = create<{ businessId: string; orders: SaleOrder[] }>(() => ({ businessId: "", orders: [] }));

/** Carga el periodo que suman las tarjetas. Montar una vez, en el Inicio. */
export const useDashboardHistory = (refreshKey: number) => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((state) => state.activeBusiness?.id);
	const timezone = useBusinessTimezone();

	useEffect(() => {
		if (!businessId) return;
		let current = true;
		const since = new Date(zonedMonthStart(new Date(), timezone, 1)).toISOString();
		fetchAllRows((from, to) =>
			supabase
				.from("orders")
				.select("id, status, fulfillment, created_at, delivered_at, subtotal, stamp_discount, delivery_cost, driver_type, order_items(product_id, product_name, quantity)")
				.eq("business_id", businessId)
				.or(PAID_OR_CASH)
				.in("status", ["delivered", "cancelled"])
				// Entregado siempre es posterior a creado: basta mirar lo creado o entregado desde entonces.
				.or(`created_at.gte.${since},delivered_at.gte.${since}`)
				.order("created_at", { ascending: false })
				.order("id")
				.range(from, to),
		).then(({ data, error }) => {
			if (error) return console.error("Error cargando las ventas:", error);
			if (!current) return;
			useHistory.setState({
				businessId,
				orders: data.map((o) => ({
					id: o.id,
					status: o.status as Order["status"],
					fulfillment: o.fulfillment as Order["fulfillment"],
					createdAt: new Date(o.created_at!),
					deliveredAt: o.delivered_at ? new Date(o.delivered_at) : undefined,
					subtotal: Number(o.subtotal),
					stampDiscount: Number(o.stamp_discount),
					deliveryCost: Number(o.delivery_cost),
					driverType: (o.driver_type as Order["driverType"]) ?? undefined,
					items: o.order_items.map((i) => ({ productId: i.product_id!, productName: i.product_name ?? "Producto", quantity: i.quantity })),
				})),
			});
		});
		return () => {
			current = false;
		};
	}, [supabase, businessId, timezone, refreshKey]);
};

// Venta del negocio: el subtotal menos el premio de sellos (lo paga el negocio), más el envío cuando lo entregó un repartidor
// propio. Si lo tomó un independiente, el envío es del repartidor.
const saleOf = (o: SaleOrder) =>
	o.subtotal - o.stampDiscount + (o.driverType === "business" ? o.deliveryCost : 0);

const isActive = ORDER_TABS.find((t) => t.id === "active")!.matches;

// Calcula las métricas del dashboard: el periodo cargado por useDashboardHistory, con los pedidos del store
// (mantenidos al día por useOrdersRealtime) encima.
// Ventas = pedidos entregados según saleOf.
export const useDashboardStats = () => {
	const recent = useOrderStore((state) => state.orders);
	const history = useHistory();
	const businessId = useAppStore((state) => state.activeBusiness?.id);
	// Hoy, la semana y el mes cuentan desde la medianoche del negocio, no la del teléfono.
	const timezone = useBusinessTimezone();
	// Con citas y productos, «Por aceptar» y «En curso» son de pedidos: las citas se ven en su pestaña Agenda.
	const agendaApart = useAppStore((state) => {
		const modes = state.activeBusiness?.fulfillmentModes ?? [];
		return modes.includes("service") && modes.length > 1;
	});

	return useMemo(() => {
		const byId = new Map<string, SaleOrder>(history.businessId === businessId ? history.orders.map((o) => [o.id, o]) : []);
		for (const o of recent) byId.set(o.id, o);
		const orders = [...byId.values()];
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

		// Pendientes y en curso salen solo del store: son los que cambian.
		for (const o of recent) {
			if (agendaApart && o.fulfillment === "service") continue;
			if (o.status === "pending") {
				pendingCount++;
				if (o.expiresAt && !o.proposedFor && (!nextExpiry || o.expiresAt < nextExpiry)) {
					nextExpiry = o.expiresAt;
				}
			} else if (isActive(o)) {
				activeCount++;
			}
		}

		for (const o of orders) {
			const created = o.createdAt.getTime();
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
	}, [recent, history, businessId, timezone, agendaApart]);
};
