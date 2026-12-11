import type { CatalogProduct, CatalogSection } from "./useBusinessCatalog";

export type ProductGroupRow = { id: string; layout: "grid" | "carousel"; products: CatalogProduct[] };
export type ListRow = CatalogProduct | ProductGroupRow;
export const isGroup = (r: ListRow): r is ProductGroupRow => "layout" in r;

/** Secciones listas para un SectionList: filtra por texto y arma cuadrícula / carrusel como un solo renglón. */
export const buildStorefrontData = (sections: CatalogSection[], query: string) => {
	const term = query.trim().toLowerCase();
	return sections
		.map((s) => {
			const products = term
				? s.products.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(term))
				: s.products;
			const layout: "list" | "grid" | "carousel" =
				s.visualizationType !== "grid" ? "list" : s.scrollDirection === "horizontal" ? "carousel" : "grid";
			// Cuadrícula y carrusel: un solo renglón de la lista contiene todos los productos de la sección.
			const rows: ListRow[] =
				layout === "list" ? products : products.length > 0 ? [{ id: `group-${s.id}`, layout, products }] : [];
			return { title: s.name, data: rows };
		})
		.filter((s) => s.data.length > 0);
};
