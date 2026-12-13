// Etiquetas que acepta la base (products_tags_check).
export const PRODUCT_TAGS = [
	{ value: "popular", label: "Más vendido" },
	{ value: "new", label: "Nuevo" },
	{ value: "spicy", label: "Picante" },
	{ value: "vegetarian", label: "Vegetariano" },
	{ value: "vegan", label: "Vegano" },
	{ value: "gluten_free", label: "Sin gluten" },
	{ value: "contains_nuts", label: "Contiene nueces" },
	{ value: "contains_dairy", label: "Contiene lácteos" },
] as const;

export type ProductTag = (typeof PRODUCT_TAGS)[number]["value"];

// product: se entrega o recoge; service: se agenda como cita y dura `durationMinutes`.
export type ProductKind = "product" | "service";
// fixed: precio exacto; estimated: precio aproximado, el negocio fija el final al terminar.
export type PriceType = "fixed" | "estimated";

// 4. La interfaz maestra del Producto
export interface Product {
	id: string;
	businessId: string;
	name: string;
	description: string;
	price: number;
	kind: ProductKind;
	priceType: PriceType;
	durationMinutes: number | null; // tiempo máximo de ejecución de un servicio
	imageUrl?: string;
	allowNote: boolean; // El cliente puede dejar instrucciones especiales para este producto (cuenta como un modificador)
	showImage: boolean; // false: sin imagen (ni la de relleno) en la app de clientes
	isAvailable: boolean;
	soldOutUntil: Date | null; // "Agotado por hoy": no se vende hasta esa hora; luego vuelve solo
	maxPerOrder: number | null; // Límite de unidades por pedido
	stock: number | null; // Inventario disponible; null = el negocio no lo controla (los servicios nunca lo llevan)
	tags: ProductTag[];
	compareAtPrice: number | null; // Precio anterior (se muestra tachado)
	calories: number | null;
	createdAt: Date;
	updatedAt: Date;
	sectionIds: string[];
	modifierGroupIds: string[];
}
