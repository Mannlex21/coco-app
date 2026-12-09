import type { AddressParts } from "@coco/shared/utils/address";

export type BusinessStatus =
	"active" | "suspended" | "pending_approval" | "inactive";
export type BusinessPlan = "free" | "basic" | "premium";
export type BusinessCategory = string; // id de business_categories (lo administra el admin)

// Cómo entrega el negocio lo que vende:
//   delivery: lo lleva un repartidor; pickup: el cliente lo recoge;
//   service: cita agendada que atiende el propio negocio (sin repartidor).
export type FulfillmentMode = "delivery" | "pickup" | "service";
// Dónde se da el servicio: en el negocio o en casa del cliente.
export type ServicePlace = "at_business" | "at_client";
// De menor a mayor capacidad; un vehículo mayor cubre a uno menor.
export type VehicleType = string; // id de vehicle_types (lo administra el admin)

export interface GeoLocation {
	lat: number;
	lng: number;
}

// Un día del horario de atención (day: 0 = domingo; close menor que open cruza la medianoche).
export interface OpeningDay {
	day: number;
	open: string; // "HH:MM"
	close: string; // "HH:MM"
	isClosed: boolean;
}

// Datos para que el cliente transfiera el apartado. Solo los ven el dueño y sus clientes.
/** Quién reparte los pedidos de un negocio. */
export type DeliveryMode = "own" | "independent" | "both";

export interface BusinessPaymentInfo {
	businessId: string;
	bankName: string;
	accountHolder: string;
	clabe: string;
	notes: string;
}

export interface Business {
	// Identificadores
	id: string; // ID generado por Firestore
	ownerId: string; // UID del usuario (dueño) en Supabase Auth

	// Información Básica
	name: string; // Nombre comercial (Ej: Tacos El Pastor)
	description?: string; // Breve reseña del negocio
	category: BusinessCategory; // 'food', 'market', 'pharmacy', etc.

	// Contacto y Ubicación (Regla 9.1 de COCO_PROJECT.md)
	address: string; // Dirección física (una línea, armada desde addressParts)
	addressParts?: AddressParts; // Desglose por campos; ausente en negocios anteriores al formulario por campos
	location: GeoLocation; // { lat: number, lng: number } para el mapa
	phone: string; // WhatsApp o teléfono de contacto

	// Identidad Visual (Regla 11.3)
	logoUrl?: string; // URL del logo (Mascota con sombrero de chef)
	coverUrl?: string; // Imagen de portada del negocio

	// Estado Operativo (Regla 6.1)
	isOpen: boolean; // Switch manual para abrir/cerrar en el Dashboard
	autoSchedule: boolean; // Se abre y cierra solo según openingHours
	openingHours: OpeningDay[]; // Horario de atención, informativo (abrir/cerrar sigue siendo manual)
	timezone: string; // Zona IANA con la que se leen los horarios de sus repartidores
	autoAssignIndependents: boolean; // Al aceptar un pedido sin repartidor propio, se ofrece a independientes disponibles
	autoAssignDrivers: boolean; // Al aceptar un pedido se asigna solo a un repartidor propio

	// Cómo atiende el negocio (ver FulfillmentMode)
	fulfillmentModes: FulfillmentMode[];
	servicePlaces: ServicePlace[]; // solo si ofrece "service"
	serviceSlotMinutes: number; // duración de una cita (15 a 480)
	serviceCapacity: number; // citas que puede atender a la vez (1 a 50)
	deliveryMinVehicle?: VehicleType; // vehículo mínimo para sus entregas (ej. muebles)
	depositHoldMinutes: number; // tiempo para pagar el apartado antes de liberar el horario
	depositRefundDays: number; // días de anticipación con los que el cliente que cancela recupera su apartado
	depositAmount: number; // apartado de una cita: se conserva si el cliente no asiste (nunca mayor al subtotal)
	depositRequired: boolean; // false = el negocio atiende sin apartado (y reporta las inasistencias al administrador)

	// Configuración de Logística
	deliveryMode: DeliveryMode; // quién reparte: repartidores propios, independientes o ambos
	deliveryCost: number; // Envío que fija el negocio (solo aplica con repartidor propio)
	requireDeliveryPin: boolean; // los pedidos a domicilio piden el PIN del cliente al entregar (se puede liberar por pedido)
	freeShippingMin?: number; // subtotal desde el que el envío es gratis (sin valor = no ofrece envío gratis)
	freeShippingSponsor: "business" | "coco"; // quién paga el envío gratis (lo fija el administrador)
	prepTimeMinutes: number; // Tiempo estimado de preparación (5 a 180 min)
	minOrder: number; // Subtotal mínimo para aceptar un pedido (0 = sin mínimo)

	// Modelo de Negocio y Monetización (Regla 5.1)
	plan: BusinessPlan; // 'basic', 'premium', etc.
	platformFee: number; // Porcentaje o comisión fija por pedido
	weeklyDebt: number; // Monto acumulado a liquidar el lunes por SPEI

	// Control de Pagos
	lastPaymentDate?: Date; // Fecha del último SPEI recibido
	paymentDeadline?: Date; // Próximo lunes de corte

	// Metadatos y Sistema
	status: BusinessStatus; // 'pending', 'active', 'suspended'
	rating?: number; // Calificación promedio (0 a 5)
	totalOrders?: number; // Contador histórico de pedidos
	createdAt: Date; // Fecha de registro
	updatedAt: Date; // Última actualización
}
