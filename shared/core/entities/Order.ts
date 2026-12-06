import type { GeoLocation } from "@coco/shared/core/entities/Business";

export type OrderStatus =
	| "pending"
	| "accepted"
	| "assigned"
	| "in_transit"
	| "delivered"
	| "cancelled";
export type PaymentStatus = "pending" | "paid";
export type DriverType = "business" | "independent";
// "system": cancelado automáticamente porque el negocio no respondió a tiempo.
export type CancelledBy = "client" | "business" | "driver" | "system";

export interface OrderItemModifier {
	name: string;
	price: number;
}

export interface OrderItem {
	id: string;
	productId: string;
	productName: string;
	quantity: number;
	unitPrice: number; // precio al momento del pedido (sin modificadores)
	modifiers: OrderItemModifier[];
	note?: string; // instrucción del cliente para este artículo
	subtotal: number; // (unitPrice + modificadores) * quantity
}

export interface Order {
	id: string;
	businessId: string;
	status: OrderStatus;

	clientId: string;
	clientName: string;
	clientPhone: string;

	driverId?: string;
	driverName?: string;
	driverType?: DriverType;

	items: OrderItem[];
	offeredCount: number; // independientes a quienes se ofreció el pedido
	notes?: string;

	deliveryAddress: string;
	deliveryLocation?: GeoLocation;

	subtotal: number;
	deliveryCost: number;
	platformFee: number;
	total: number; // subtotal + deliveryCost; se cobra en efectivo al entregar

	paymentStatus: PaymentStatus;

	expiresAt?: Date; // límite para aceptar un pedido pending

	cancelledBy?: CancelledBy;
	cancellationReason?: string;

	createdAt: Date;
	updatedAt: Date;
	deliveredAt?: Date;
}
