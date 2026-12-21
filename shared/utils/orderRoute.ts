import type { MapStop } from "@coco/shared/components/OrderTrackingMap";
import type { GeoLocation, Order } from "@coco/shared/core/entities";

type Viewer = "client" | "business" | "driver";

/**
 * Pedido en efectivo que lleva un repartidor independiente: al terminar regresa el dinero al negocio. Esa vuelta es la
 * tercera parada del mapa, que ven el negocio y el repartidor pero no el cliente.
 */
const returnsCash = (o: Order) =>
	o.fulfillment === "delivery" && o.paymentMethod === "cash" && o.driverType === "independent" && !o.cashHandedAt && !o.cashConfirmedAt;

/** El repartidor ya entregó y todavía debe regresar el efectivo: el mapa sigue para el negocio y el repartidor. */
export const cashReturnPending = (o: Order) => o.status === "delivered" && o.paymentStatus === "paid" && returnsCash(o);

/**
 * Paradas del mapa de un pedido a domicilio de negocio: negocio, cliente y, para el negocio y el repartidor cuando el
 * efectivo se regresa, otra vez el negocio. Las paradas sin punto no se dibujan.
 */
export const orderRouteStops = (order: Order, viewer: Viewer, business: Partial<GeoLocation> | null | undefined): MapStop[] => {
	const shop = business ?? order.pickupLocation ?? null;
	const delivered = order.status === "delivered";
	const stops: MapStop[] = [
		{ place: "place", done: order.status === "in_transit" || delivered, location: shop },
		{ place: "client", done: delivered, location: order.deliveryLocation ?? null },
	];
	if (viewer !== "client" && returnsCash(order)) stops.push({ place: "place", done: false, location: shop });
	return stops;
};

/** ¿Se muestra el mapa en vivo? Desde que el repartidor acepta; el negocio y el repartidor lo conservan hasta regresar el efectivo. */
export const showsLiveRoute = (order: Order, viewer: Viewer) =>
	!!order.driverId &&
	order.fulfillment === "delivery" &&
	(order.status === "assigned" || order.status === "in_transit" || (viewer !== "client" && cashReturnPending(order)));
