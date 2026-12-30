import type {
	FulfillmentMode,
	GeoLocation,
	ServicePlace,
	VehicleType,
} from "@coco/shared/core/entities/Business";

export type OrderStatus =
	| "pending"
	| "accepted"
	| "ready" // para recoger: el negocio ya lo tiene listo
	| "assigned"
	| "in_transit"
	| "delivered"
	| "cancelled";
export type PaymentStatus = "pending" | "paid";
export type DriverType = "business" | "independent";
// "system": cancelado automáticamente porque el negocio no respondió a tiempo.
// "errand" = mandado: pedido sin negocio que toma un repartidor independiente.
export type OrderKind = "business" | "errand";
/** Id de un tipo del catálogo `errand_types` ("freight" es el flete). */
export type ErrandType = string;
// driver_advances: el repartidor pone el dinero y el cliente se lo paga al recibir.
// driver_picks_up: el repartidor pasa primero por el dinero con el cliente.
export type ErrandPayment = "driver_advances" | "driver_picks_up";
export type CancelledBy = "client" | "business" | "driver" | "system";
/** La base lo pone al cancelar un envío que se ofreció y nadie quiso llevar (no es culpa del negocio). */
export const NO_DRIVER_CANCEL_REASON = "Ningún repartidor tomó el pedido";

export interface OrderItemModifier {
	groupId?: string;
	name: string;
	price: number;
}

export interface OrderItem {
	id: string;
	productId: string;
	productName: string;
	variantId?: string;
	quantity: number;
	/** Por peso o medida: «550 g» y el nombre sin el paso. */
	measured?: { amount: string; name: string };
	unitPrice: number; // precio al momento del pedido (sin modificadores)
	modifiers: OrderItemModifier[];
	note?: string; // instrucción del cliente para este artículo
	attachmentLabel?: string; // qué pedía el producto
	attachmentPaths: string[]; // archivos de este renglón (bucket privado)
	attachmentUnits: { pages: number; copies: number }[]; // en el mismo orden; vacío si la cantidad no sale de ellos
	subtotal: number; // (unitPrice + modificadores) * quantity
}

/** Copia del recorrido al entregar: paradas y camino del repartidor ([lng, lat]), para verlo en el historial. */
export interface RouteSnapshot {
	stops: { place: "client" | "place"; done: boolean; location: GeoLocation | null }[];
	trail: [number, number][];
}

export interface Order {
	id: string;
	hasAlcohol?: boolean;
	kind: OrderKind;
	businessId: string; // "" en un mandado

	status: OrderStatus;

	clientId: string;
	clientName: string;
	clientPhone: string;

	driverId?: string;
	driverName?: string;
	driverPhone?: string;
	driverType?: DriverType;

	items: OrderItem[];
	attachmentPath?: string; // receta o archivo que adjuntó el cliente (bucket privado)
	offeredCount: number; // independientes a quienes se ofreció el pedido
	notes?: string;
	driverNotes?: string; // Nota del cliente para el repartidor (solo envío a domicilio)

	deliveryAddress: string;
	deliveryLocation?: GeoLocation;

	// delivery: lo lleva un repartidor; pickup: recoge en el negocio; service: cita agendada.
	// En pickup y service no hay repartidor ni envío.
	fulfillment: FulfillmentMode;
	scheduledFor?: Date; // fecha y hora de la cita (service)
	servicePlace?: ServicePlace;
	/** Con tarjeta el pedido no existe para el negocio hasta `cardPaidAt`, y nadie cobra efectivo. */
	paymentMethod: "cash" | "card";
	cardPaidAt?: Date;
	/** Lo ya cobrado a la tarjeta (en un mandado, la tarifa al momento de pagar). */
	cardAmount?: number;
	depositAmount: number; // apartado de la cita, por transferencia aparte
	depositDueAt?: Date; // límite para pagar el apartado; luego la cita se libera sola
	durationMinutes?: number; // lo que dura la cita (suma de sus servicios)
	totalIsEstimate: boolean; // el monto es aproximado: el negocio fija el final al cerrar
	depositPaidAt?: Date; // el negocio confirmó que lo recibió
	depositProofUrl?: string; // foto del comprobante de la transferencia que subió el cliente
	depositReportedAt?: Date; // el cliente avisó que ya transfirió el apartado (el negocio aún no lo confirma)
	proposedFor?: Date; // nuevo horario que propone el negocio: el cliente lo acepta o rechaza
	proposalNote?: string;
	proposalExpiresAt?: Date; // si el cliente no responde antes, la cita se cancela y se devuelve el apartado
	noShow: boolean; // el cliente no asistió (la cita queda cancelada)
	pinRequired: boolean; // la entrega pide el PIN del cliente (lo decide el negocio al crearse el pedido; los mandados siempre)
	pinReleasedAt?: Date; // el negocio liberó el PIN: el repartidor ya no lo necesita
	offerUntil?: Date; // hasta cuándo se busca repartidor independiente (mientras dura no se puede repartir de otra forma)
	reportAvailableAt?: Date; // desde cuándo se puede reportar al repartidor independiente en camino (entrega esperada + gracia)
	// Apartado de una cita cancelada: por devolver, devuelto (con comprobante) o perdido por el cliente.
	depositRefund?: "pending" | "refunded" | "forfeited";
	depositRefundDueAt?: Date; // límite del negocio para devolverlo antes de que el cliente pueda reportar
	refundEvidenceUrl?: string; // comprobante de la transferencia de devolución
	minVehicle?: VehicleType; // vehículo mínimo que exige el pedido (mandados)
	allowedVehicles?: VehicleType[]; // tipos de vehículo que puede llevarlo (pedidos de negocio); sin valor = cualquiera
	vehicleId?: string; // vehículo con el que lo lleva el repartidor

	// Solo mandados. En un mandado `subtotal` es el dinero que se adelanta o recoge y
	// `deliveryCost` la tarifa acordada.
	errandType?: ErrandType;
	errandDescription?: string;
	pickupAddress?: string; // donde se hace el mandado
	pickupLocation?: GeoLocation;
	errandPayment?: ErrandPayment;
	advanceCollectedAt?: Date; // el repartidor ya recogió el dinero con el cliente
	cancelRequestedAt?: Date; // el cliente pidió cancelar de común acuerdo
	startedAt?: Date; // mandado: el repartidor lo inició (va a la primera parada)
	routeSnapshot?: RouteSnapshot; // al entregar: paradas y camino recorrido, para el historial

	subtotal: number;
	deliveryCost: number; // lo que paga el cliente por el envío (0 si es gratis)
	driverFee: number; // parte del repartidor independiente: la toma del efectivo que cobra
	driverFeeExtra: number; // parte de driverFee que el negocio puso de más al anunciar (lo pactado con el cliente es driverFee - driverFeeExtra)
	freeShipping: boolean; // el cliente no paga envío (el repartidor aun se queda con su parte)
	shippingSponsor?: "business" | "coco"; // quién paga el envío gratis
	shippingCredit: number; // abono de Coco al negocio por ese envío (se descuenta en su corte)
	platformFee: number;
	total: number; // subtotal - stampDiscount + deliveryCost; se cobra en efectivo al entregar
	stampDiscount: number; // premio de la tarjeta de sellos; lo paga el negocio

	paymentStatus: PaymentStatus;

	expiresAt?: Date; // límite para aceptar un pedido pending

	cancelledBy?: CancelledBy;
	cancellationReason?: string;

	createdAt: Date;
	updatedAt: Date;
	deliveredAt?: Date;
	// Rendición del efectivo (independiente): el repartidor lo entrega al negocio y este confirma. Ver cashToBusiness.
	cashHandedAt?: Date;
	cashConfirmedAt?: Date;
	cashReportOpenAt?: Date; // hay un reporte de dinero abierto: la rendición queda en revisión del administrador
}
