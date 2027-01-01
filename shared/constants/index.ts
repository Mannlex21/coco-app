export * from "@coco/shared/constants/tables";
export * from "@coco/shared/constants/roles";

export const PLATFORM = {
	NAME: "Coco",
	FEE_BUSINESS: 8,
	WEEKLY_DEADLINE_DAYS: 7,
	DRIVER_MAX_ACTIVE_ORDERS_MVP: 1,
};

export const MINIMUM_DRIVER_EARNINGS = {
	simple: 25,
	with_wait: 50,
	document: 30,
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
	pending: "Esperando confirmación",
	accepted: "Pedido confirmado",
	assigned: "Repartidor asignado",
	in_transit: "En camino",
	delivered: "Entregado",
	cancelled: "Cancelado",
};

export const ORDER_STATUS_EMOJI: Record<string, string> = {
	pending: "🕐",
	accepted: "✅",
	assigned: "🛵",
	in_transit: "📍",
	delivered: "🎉",
	cancelled: "❌",
};

export const BUSINESS_CATEGORY_LABELS: Record<string, string> = {
	food: "Restaurante",
	cafe: "Cafetería y postres",
	bakery: "Panadería y pastelería",
	grocery: "Abarrotes / Supermercado",
	pharmacy: "Farmacia",
	retail: "Tienda (ropa, regalos, electrónica…)",
	hardware: "Ferretería y materiales",
	fast_food: "Comida rápida",
	icecream: "Helados y aguas",
	snacks: "Snacks y botanas",
	tortilla: "Tortillería",
	clothing: "Ropa y calzado",
	stationery: "Papelería",
	gifts: "Regalos",
	jewelry: "Joyería y bisutería",
	fabrics: "Telas y mercería",
	paint: "Pinturas",
	furniture: "Mueblería",
	appliances: "Electrodomésticos",
	home_improvement: "Mejoras del hogar",
	pets: "Mascotas (alimento y accesorios)",
	florist: "Florería",
	beauty: "Belleza y barbería",
	health: "Salud y bienestar",
	repairs: "Reparaciones y oficios a domicilio",
	auto: "Taller y lavado de autos",
	professional: "Asesoría y servicios profesionales",
	education: "Clases y capacitación",
	services: "Otros servicios con cita",
	butcher: "Carnicería",
	poultry: "Pollería",
	seafood: "Pescadería y mariscos",
	produce: "Frutería y verdulería",
	dairy: "Cremería y salchichonería",
	water: "Agua purificada",
	candy: "Dulcería",
	auto_parts: "Refaccionaria",
	electronics: "Celulares y electrónica",
	toys: "Juguetería",
	laundry: "Lavandería y tintorería",
	other: "Otro negocio",
};

// Cómo se agrupan los giros en el registro del negocio.
export const BUSINESS_CATEGORY_GROUPS: { title: string; categories: string[] }[] = [
	{ title: "Comida y bebida", categories: ["food", "fast_food", "cafe", "bakery", "icecream", "snacks", "tortilla", "butcher", "poultry", "seafood", "produce", "dairy", "water", "candy"] },
	{
		title: "Tiendas y productos",
		categories: [
			"grocery", "pharmacy", "clothing", "stationery", "gifts", "jewelry", "fabrics", "retail",
			"hardware", "paint", "furniture", "appliances", "home_improvement", "pets", "florist", "auto_parts", "electronics", "toys",
		],
	},
	{
		title: "Servicios con cita",
		categories: ["beauty", "health", "repairs", "auto", "professional", "education", "laundry", "services"],
	},
	{ title: "Otros", categories: ["other"] },
];

// Qué suele ofrecer cada giro; solo es la sugerencia inicial al registrar el negocio.
export const DEFAULT_FULFILLMENT_BY_CATEGORY: Record<
	string,
	("delivery" | "pickup" | "service")[]
> = {
	food: ["delivery", "pickup"],
	cafe: ["delivery", "pickup"],
	bakery: ["delivery", "pickup"],
	grocery: ["delivery", "pickup"],
	pharmacy: ["delivery", "pickup"],
	retail: ["delivery", "pickup"],
	hardware: ["delivery", "pickup"],
	fast_food: ["delivery", "pickup"],
	icecream: ["delivery", "pickup"],
	snacks: ["delivery", "pickup"],
	tortilla: ["delivery", "pickup"],
	clothing: ["delivery", "pickup"],
	stationery: ["delivery", "pickup"],
	gifts: ["delivery", "pickup"],
	jewelry: ["delivery", "pickup"],
	fabrics: ["delivery", "pickup"],
	paint: ["delivery", "pickup"],
	furniture: ["delivery", "pickup"],
	appliances: ["delivery", "pickup"],
	home_improvement: ["delivery", "pickup"],
	pets: ["delivery", "pickup"],
	florist: ["delivery", "pickup"],
	beauty: ["service"],
	health: ["service"],
	repairs: ["service"],
	auto: ["service"],
	professional: ["service"],
	education: ["service"],
	services: ["service"],
	butcher: ["delivery", "pickup"],
	poultry: ["delivery", "pickup"],
	seafood: ["delivery", "pickup"],
	produce: ["delivery", "pickup"],
	dairy: ["delivery", "pickup"],
	water: ["delivery", "pickup"],
	candy: ["delivery", "pickup"],
	auto_parts: ["delivery", "pickup"],
	electronics: ["delivery", "pickup"],
	toys: ["delivery", "pickup"],
	laundry: ["service"],
	other: ["delivery"],
};

// Dónde suele atender cada servicio (sugerencia inicial): los oficios van al domicilio del cliente.
export const DEFAULT_SERVICE_PLACES_BY_CATEGORY: Record<string, ("at_business" | "at_client")[]> = {
	repairs: ["at_client"],
};

export const FULFILLMENT_LABELS = {
	delivery: "Envío a domicilio",
	pickup: "Recoger en el negocio",
	service: "Servicio con cita",
} as const;

// Cómo se paga un pedido aún no pagado, según cómo se entrega. Mismo texto en cliente y negocio.
/** Cómo se paga (o se pagó) un pedido, para su detalle. */
export const paymentNote = (order: {
	paymentMethod: "cash" | "card";
	cardPaidAt?: Date;
	paymentStatus: string;
	status: string;
	fulfillment: "delivery" | "pickup" | "service";
}) => {
	if (order.paymentMethod === "card") {
		if (order.status === "cancelled") return order.cardPaidAt ? "Se devuelve el pago a la tarjeta" : "No se cobró";
		return order.cardPaidAt ? "Pagado con tarjeta" : "Falta el pago con tarjeta";
	}
	return order.paymentStatus === "paid" ? "Pagado" : CASH_PAYMENT_NOTES[order.fulfillment];
};

export const CASH_PAYMENT_NOTES = {
	delivery: "Pago en efectivo al recibir el pedido",
	pickup: "Pago en efectivo en el negocio al recoger",
	service: "Pago en efectivo al terminar el servicio",
} as const;

export const SERVICE_PLACE_LABELS = {
	at_business: "En el negocio",
	at_client: "Visita a domicilio",
} as const;

export const VEHICLE_LABELS = {
	bicycle: "Bicicleta",
	motorcycle: "Moto",
	car: "Auto",
	pickup: "Camioneta",
	van: "Van",
	truck: "Camión",
} as const;

// Qué permite cada vehículo: decide los pedidos, mandados y fletes que se le ofrecen.
export const VEHICLE_DESCRIPTIONS = {
	bicycle: "Entregas cortas y ligeras",
	motorcycle: "Entregas y mandados rápidos",
	car: "Entregas, mandados y paquetes medianos",
	pickup: "Además, fletes ligeros y cargas voluminosas",
	van: "Fletes, mudanzas pequeñas y mucha carga",
	truck: "Fletes y mudanzas grandes",
} as const;

export const COLLECTIONS = {
	USERS: "users",
	BUSINESSES: "businesses",
	PRODUCTS: "products",
	ORDERS: "orders",
	DRIVER_ACCOUNTS: "driverAccounts",
};

export const RTDB_PATHS = {
	TRACKING: (orderId: string) => `tracking/${orderId}`,
};
export const LAYOUT = {
	TAB_BAR_HEIGHT: 70, // altura base del tab bar definida en MainNavigator
	KEYBOARD_EXTRA_SCROLL: 130, // offset extra para KeyboardAwareScrollView
};
