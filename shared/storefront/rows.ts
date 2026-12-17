import type { CatalogProduct, CatalogSection } from "./useBusinessCatalog";

export type ProductGroupRow = { id: string; layout: "grid" | "carousel" | "big"; products: CatalogProduct[] };
export type ListRow = CatalogProduct | ProductGroupRow;
export const isGroup = (r: ListRow): r is ProductGroupRow => "layout" in r;

/** Hasta este número de productos la tienda se ve con tarjetas grandes y sin barra de categorías. */
const SMALL_STORE_MAX = 6;
export const isSmallStore = (sections: CatalogSection[]) => {
	const count = new Set(sections.flatMap((s) => s.products.map((p) => p.id))).size;
	return count > 0 && count <= SMALL_STORE_MAX;
};

/**
 * Secciones listas para un SectionList: filtra por texto y tipo (productos o servicios) y arma cuadrícula /
 * carrusel / tarjetas grandes como un solo renglón.
 */
export const buildStorefrontData = (sections: CatalogSection[], query: string, kind?: "product" | "service") => {
	const ofKind = kind
		? sections.map((s) => ({ ...s, products: s.products.filter((p) => p.kind === kind) }))
		: sections;
	const small = isSmallStore(ofKind);
	const term = query.trim().toLowerCase();
	return ofKind
		.map((s) => {
			const products = term
				? s.products.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(term))
				: s.products;
			const layout: "list" | "grid" | "carousel" | "big" = small
				? "big"
				: s.visualizationType !== "grid"
					? "list"
					: s.scrollDirection === "horizontal"
						? "carousel"
						: "grid";
			// Cuadrícula y carrusel: un solo renglón de la lista contiene todos los productos de la sección.
			const rows: ListRow[] =
				layout === "list" ? products : products.length > 0 ? [{ id: `group-${s.id}`, layout, products }] : [];
			return { title: s.name, data: rows };
		})
		.filter((s) => s.data.length > 0);
};
