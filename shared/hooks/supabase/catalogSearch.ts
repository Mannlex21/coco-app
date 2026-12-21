import type { SupabaseClient } from "@supabase/supabase-js";

type Catalog = "products" | "sections" | "modifier_options" | "modifier_groups";

/**
 * Ids del catálogo del negocio que se parecen a lo escrito (tolera errores de dedo, acentos y mayúsculas), del más al menos
 * parecido. Los buscadores del catálogo los usan como filtro `id in (…)` de su consulta de siempre.
 */
export const catalogSearchIds = async (supabase: SupabaseClient, businessId: string, kind: Catalog, term: string) => {
	const { data, error } = await supabase.rpc("search_catalog_ids", { p_business: businessId, p_kind: kind, p_term: term.trim() });
	if (error) throw error;
	return (data ?? []) as string[];
};
