import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { mapProduct, mapSection } from "@coco/shared/core/mappers";
import { sectionProducts } from "@coco/shared/core/reorder";
import type { Business, ModifierGroup, Product, Section } from "@coco/shared/core/entities";
import { hasNoStock } from "@coco/shared/core/productOptions";
import type { Tables } from "@coco/shared/core/database.types";

type OptionRow = Tables<"modifier_options">;
type GroupRow = Tables<"modifier_groups"> & {
	modifier_group_options: { position: number; modifier_options: OptionRow | null }[] | null;
};
export type ProductRow = Tables<"products"> & {
	product_variants: Tables<"product_variants">[] | null;
	product_modifiers: { position: number; modifier_groups: GroupRow | null }[] | null;
};
type SectionRow = Tables<"sections"> & {
	product_sections: { position: number; products: ProductRow | null }[] | null;
};

/** Columnas de un producto con sus grupos de modificadores y opciones, en su orden. */
export const PRODUCT_SELECT = `*, product_variants(*), product_modifiers(position, modifier_groups(*, modifier_group_options(position, modifier_options(*))))`;

const SELECT = `*, product_sections(position, products(${PRODUCT_SELECT}))`;

export const mapGroup = (g: GroupRow): ModifierGroup => ({
	id: g.id,
	name: g.name,
	internalName: g.internal_name ?? g.name,
	minSelectable: g.min_selectable ?? 0,
	maxSelectable: g.max_selectable ?? 1,
	isAvailable: g.is_available,
	choices: [...(g.modifier_group_options ?? [])]
		.sort((a, b) => a.position - b.position)
		.map((l) => l.modifier_options)
		.filter((o): o is OptionRow => !!o && o.is_available)
		.map((o) => ({
			id: o.id,
			name: o.name,
			extraPrice: o.extra_price ?? undefined,
			isAvailable: o.is_available,
			imageUrl: o.image_url ?? undefined,
		})),
});

export interface CatalogProduct extends Product {
	groups: ModifierGroup[];
}

/**
 * El producto se personaliza (extras u instrucciones especiales): su «+» abre el detalle y cada variante es una línea
 * propia del carrito. Sin eso, el «+» suma unidades a una sola línea.
 */
export const productHasOptions = (p: CatalogProduct) =>
	p.groups.length > 0 || p.variants.length > 0 || p.saleUnit !== "piece" || !!p.attachmentKind || (p.allowNote && p.kind === "product");

/** Producto con sus grupos disponibles (los que tienen al menos una opción), en el orden del negocio. */
export const toCatalogProduct = (p: ProductRow): CatalogProduct => {
	const groups = [...(p.product_modifiers ?? [])]
		.sort((a, b) => a.position - b.position)
		.map((pm) => pm.modifier_groups)
		.filter((g): g is GroupRow => !!g && g.is_available)
		.map(mapGroup)
		.filter((g) => g.choices.length > 0);
	return { ...mapProduct(p), groups };
};
export interface CatalogSection extends Omit<Section, "products"> {
	products: CatalogProduct[];
}

/** El producto se puede pedir: no está pausado ni agotado por hoy. */
export const isOrderable = (p: Product) =>
	p.isAvailable &&
	(!p.soldOutUntil || p.soldOutUntil.getTime() <= Date.now()) &&
	!hasNoStock(p);

/**
 * Catálogo que ve el cliente: solo secciones activas y dentro de su horario (se evalúa en la
 * zona del negocio con `is_on_shift`), con sus productos y grupos de modificadores.
 */
export const useBusinessCatalog = (business: Pick<Business, "id" | "timezone">) => {
	const supabase = useSupabaseContext();
	const [sections, setSections] = useState<CatalogSection[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const { data, error: err } = await supabase
				.from("sections")
				.select(SELECT)
				.eq("business_id", business.id)
				.eq("is_available", true)
				.order("position");
			if (err) throw err;

			const rows = (data ?? []) as unknown as SectionRow[];
			const onShift = await Promise.all(
				rows.map(async (row) => {
					if (!row.schedule) return true;
					const { data: ok, error: shiftError } = await supabase.rpc("is_on_shift", {
						p_schedule: row.schedule,
						p_timezone: business.timezone,
					});
					// Ante un fallo se muestra la sección: la base valida al pedir.
					return shiftError ? true : !!ok;
				}),
			);

			const visible = rows
				.filter((_, i) => onShift[i])
				.map((row) => {
					// Orden de la sección (product_sections.position), no el global del producto.
					const products = sectionProducts(row.product_sections)
						// Un producto pausado no se muestra; el agotado sí (con su etiqueta).
						.filter((p) => p.is_available)
						.map(toCatalogProduct);
					return { ...mapSection(row), products };
				})
				.filter((s) => s.products.length > 0);

			setSections(visible);
			setError(null);
		} catch (e: any) {
			console.error("Error cargando el catálogo:", e);
			setError("No se pudo cargar el catálogo. Revisa tu conexión.");
		} finally {
			setLoading(false);
		}
	}, [supabase, business.id, business.timezone]);

	useEffect(() => {
		load();
	}, [load]);

	return { sections, loading, error, refetch: load };
};
