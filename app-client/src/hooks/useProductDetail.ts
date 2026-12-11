import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	PRODUCT_SELECT,
	toCatalogProduct,
	type CatalogProduct,
	type ProductRow,
} from "@/hooks/useBusinessCatalog";

export interface CrossSellGroup {
	id: string;
	/** Título que escribió el negocio, ej. «Agrega acompañamientos». */
	title: string;
	layout: "list" | "grid";
	items: CatalogProduct[];
}

type SuggestedRow = ProductRow & {
	product_sections: { sections: { is_available: boolean } | null }[] | null;
};
type DetailRow = ProductRow & {
	product_cross_sell_groups:
		| {
				id: string;
				name: string;
				position: number | null;
				is_available: boolean;
				visualization_type: "list" | "grid";
				product_cross_sell_items: { position: number | null; products: SuggestedRow | null }[] | null;
		  }[]
		| null;
};

const SELECT = `${PRODUCT_SELECT}, product_cross_sell_groups(id, name, position, is_available, visualization_type, product_cross_sell_items(position, products(${PRODUCT_SELECT}, product_sections(sections(is_available)))))`;

/** Lo recomendado se ve si no está pausado y está en alguna sección disponible (los borradores no se ven). */
const isVisible = (p: SuggestedRow) =>
	p.is_available && (p.product_sections ?? []).some((ps) => ps.sections?.is_available);

const byPosition = (a: { position: number | null }, b: { position: number | null }) =>
	(a.position ?? 0) - (b.position ?? 0);

/** Un producto con todo lo que se muestra en su página: opciones y ventas cruzadas. */
export const useProductDetail = (productId: string) => {
	const supabase = useSupabaseContext();
	const [product, setProduct] = useState<CatalogProduct | null>(null);
	const [crossSells, setCrossSells] = useState<CrossSellGroup[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const { data, error: err } = await supabase
				.from("products")
				.select(SELECT)
				.eq("id", productId)
				.maybeSingle();
			if (err) throw err;
			const row = data as unknown as DetailRow | null;
			if (!row) {
				setProduct(null);
				setError("Este producto ya no está disponible.");
				return;
			}
			setProduct(toCatalogProduct(row));
			setCrossSells(
				[...(row.product_cross_sell_groups ?? [])]
					.filter((g) => g.is_available)
					.sort(byPosition)
					.map((g) => ({
						id: g.id,
						title: g.name,
						layout: g.visualization_type,
						items: [...(g.product_cross_sell_items ?? [])]
							.sort(byPosition)
							.map((i) => i.products)
							.filter((p): p is SuggestedRow => !!p && p.id !== productId && isVisible(p))
							.map(toCatalogProduct),
					}))
					.filter((g) => g.items.length > 0),
			);
			setError(null);
		} catch (e) {
			console.error("Error cargando el producto:", e);
			setError("No se pudo cargar el producto. Revisa tu conexión.");
		} finally {
			setLoading(false);
		}
	}, [supabase, productId]);

	useEffect(() => {
		load();
	}, [load]);

	return { product, crossSells, loading, error, refetch: load };
};
