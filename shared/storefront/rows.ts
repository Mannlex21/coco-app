import { FUZZY_MIN, fuzzyScore } from "@coco/shared/utils/fuzzy";
import type { CatalogProduct, CatalogSection } from "./useBusinessCatalog";

export type ProductGroupRow = { id: string; layout: "list" | "grid" | "carousel" | "big"; products: CatalogProduct[] };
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
export const buildStorefrontData = (sections: CatalogSection[], query: string, kind?: "product" | "service", listColumns = 1) => {
	const ofKind = kind
		? sections.map((s) => ({ ...s, products: s.products.filter((p) => p.kind === kind) }))
		: sections;
	const small = isSmallStore(ofKind);
	const term = query.trim();
	return ofKind
		.map((s) => {
			// Con lo escrito: los que se parecen (tolera errores de dedo y acentos), los más parecidos primero.
			const products = term
				? s.products
						.map((p) => ({ p, name: fuzzyScore(term, p.name), description: fuzzyScore(term, p.description) }))
						.filter((x) => Math.max(x.name, x.description) >= FUZZY_MIN)
						.sort((a, b) => Math.max(b.name, 0.5 * b.description) - Math.max(a.name, 0.5 * a.description))
						.map((x) => x.p)
				: s.products;
			const layout: "list" | "grid" | "carousel" | "big" = small
				? "big"
				: s.visualizationType !== "grid"
					? "list"
					: s.scrollDirection === "horizontal"
						? "carousel"
						: "grid";
			// Cuadrícula y carrusel: un solo renglón de la lista contiene todos los productos de la sección.
			// Lista en columnas (tablet): un renglón por cada tanda de `listColumns` productos.
			const rows: ListRow[] =
				layout === "list"
					? listColumns === 1
						? products
						: Array.from({ length: Math.ceil(products.length / listColumns) }, (_, i) => ({
								id: `group-${s.id}-${i}`,
								layout,
								products: products.slice(i * listColumns, (i + 1) * listColumns),
							}))
					: products.length > 0
						? [{ id: `group-${s.id}`, layout, products }]
						: [];
			return { title: s.name, data: rows };
		})
		.filter((s) => s.data.length > 0);
};
