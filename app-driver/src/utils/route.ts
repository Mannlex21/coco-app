import { cashReturnPending } from "@coco/shared/utils/orderRoute";
import type { GeoLocation } from "@coco/shared/core/entities";
import { isActive, type DriverOrder } from "@/hooks/useDriverStore";
import { haversineKm, isValidGeo } from "@/utils/geo";
import { cashToBusiness, isErrand } from "@/utils/orderUi";

export interface RouteStop {
	orderId: string;
	/** recoger en el negocio, entregar al cliente o regresar el efectivo al negocio. */
	type: "pickup" | "delivery" | "return";
	location?: GeoLocation;
	address: string;
}

/** Pedidos (no mandados) con algo pendiente: en curso, o entregados con efectivo por regresar al negocio. */
export const isOnRoute = (o: DriverOrder) =>
	!isErrand(o) && o.fulfillment === "delivery" && (isActive(o) || (cashReturnPending(o) && cashToBusiness(o) > 0));

const pendingStops = (o: DriverOrder): RouteStop[] => {
	const shop = o.businessLocation ?? o.pickupLocation;
	const pickup: RouteStop = { orderId: o.id, type: "pickup", location: shop, address: o.businessAddress };
	const delivery: RouteStop = { orderId: o.id, type: "delivery", location: o.deliveryLocation, address: o.deliveryAddress };
	const back: RouteStop = { ...pickup, type: "return" };
	if (o.status === "delivered") return [back];
	const returns =
		o.paymentMethod === "cash" && o.driverType === "independent" && !o.cashHandedAt && !o.cashConfirmedAt && cashToBusiness(o) > 0;
	return [...(o.status === "assigned" ? [pickup] : []), delivery, ...(returns ? [back] : [])];
};

/**
 * Orden sugerido: siempre la parada más cercana entre las que ya se pueden hacer (de cada pedido, la siguiente: no se
 * entrega sin recoger). Sin punto en el mapa o sin ubicación propia se respeta la antigüedad del pedido.
 */
export const buildRoute = (orders: DriverOrder[], from?: GeoLocation | null): RouteStop[] => {
	const queues = orders
		.filter(isOnRoute)
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
		.map(pendingStops);
	const route: RouteStop[] = [];
	let here = from ?? undefined;
	const distance = (s: RouteStop) => (here && isValidGeo(s.location) ? haversineKm(here, s.location) : Infinity);
	while (queues.some((q) => q.length > 0)) {
		const next = queues.filter((q) => q.length > 0).reduce((best, q) => (distance(q[0]) < distance(best[0]) ? q : best));
		const stop = next.shift()!;
		route.push(stop);
		here = stop.location ?? here;
	}
	return route;
};
