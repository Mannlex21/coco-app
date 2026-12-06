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

// 4. La interfaz maestra del Producto
export interface Product {
	id: string;
	businessId: string;
	name: string;
	description: string;
	price: number;
	imageUrl?: string;
	isAvailable: boolean;
	soldOutUntil: Date | null; // "Agotado por hoy": no se vende hasta esa hora; luego vuelve solo
	maxPerOrder: number | null; // Límite de unidades por pedido
	tags: ProductTag[];
	compareAtPrice: number | null; // Precio anterior (se muestra tachado)
	calories: number | null;
	position: number;
	createdAt: Date;
	updatedAt: Date;
	sectionIds: string[];
	modifierGroupIds: string[];
}
