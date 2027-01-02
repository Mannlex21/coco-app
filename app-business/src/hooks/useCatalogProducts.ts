import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { mapProduct } from "@coco/shared/core/mappers";
import { TABLES } from "@coco/shared/constants";
import type { Product } from "@coco/shared/core/entities";

/**
 * Todos los productos de un catálogo, leídos al volver a la pantalla. Aparte de `useProduct`: su lista se
 * recorta con la búsqueda de la pestaña Productos. `null` mientras no llega (o si falla): no se muestra ayuda.
 */
export const useCatalogProducts = (kind: "product" | "service") => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const [products, setProducts] = useState<Product[] | null>(null);

	const reload = useCallback(async () => {
		if (!businessId) return;
		const { data, error } = await supabase.from(TABLES.PRODUCTS).select("*").eq("business_id", businessId).eq("kind", kind);
		setProducts(error ? null : (data ?? []).map((row: any) => mapProduct(row, [])));
	}, [supabase, businessId, kind]);

	useFocusEffect(
		useCallback(() => {
			reload();
		}, [reload]),
	);

	return { products, reload };
};
