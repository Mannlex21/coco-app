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

// piece: por pieza; kg, m, l: a granel en pasos de `unitStep` (el precio es por paso).
export type SaleUnit = "piece" | "kg" | "m" | "l";
/** Mayoreo: desde `min` unidades, cada una cuesta `price`. */
export interface PriceTier {
	min: number;
	price: number;
}
export type AttachmentKind = "file" | "prescription";
/** Cantidad de un producto con archivos: la elige el cliente, sale de cuántos archivos o de cuántas páginas. */
export type AttachmentCount = "manual" | "file" | "page";

export interface ProductVariant {
	id: string;
	value1: string;
	value2: string | null;
	price: number | null; // null = el del producto
	stock: number | null;
	imageUrl?: string;
	isAvailable: boolean;
}

// 4. La interfaz maestra del Producto
export interface Product {
	id: string;
	isAlcohol?: boolean;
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
	saleUnit: SaleUnit;
	unitStep: number;
	priceTiers: PriceTier[];
	variantNames: string[]; // p. ej. ["Talla", "Color"]
	variants: ProductVariant[];
	extraImages: string[];
	leadTimeHours: number | null; // por encargo: el cliente elige fecha y hora
	attachmentKind: AttachmentKind | null; // el cliente adjunta un archivo ('prescription' solo en datos antiguos)
	attachmentLabel: string | null; // qué se le pide: «Receta médica», «Diseño»…
	attachmentRequired: boolean;
	attachmentCount: AttachmentCount;
}
