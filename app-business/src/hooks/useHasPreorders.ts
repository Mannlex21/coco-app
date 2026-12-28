import { useEffect, useState } from "react";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useProductStore } from "@coco/shared/hooks/useProductStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { TABLES } from "@coco/shared/constants";

/**
 * Hay entregas programadas que agendar: el negocio tiene productos por encargo, o le queda algún encargo sin cerrar
 * (quitar el producto no esconde lo que aún debe entregar).
 */
export const useHasPreorders = () => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	// Al cambiar el catálogo en pantalla se vuelve a contar.
	const products = useProductStore((s) => s.products);
	const pending = useOrderStore((s) =>
		s.orders.some((o) => o.fulfillment !== "service" && !!o.scheduledFor && (o.status === "pending" || o.status === "accepted" || o.status === "ready" || o.status === "in_transit")),
	);
	const [found, setFound] = useState<{ businessId: string; has: boolean }>();

	useEffect(() => {
		if (!businessId) return;
		let alive = true;
		supabase
			.from(TABLES.PRODUCTS)
			.select("id", { count: "exact", head: true })
			.eq("business_id", businessId)
			.not("lead_time_hours", "is", null)
			.then(({ count, error }) => {
				if (alive && !error) setFound({ businessId, has: !!count });
			});
		return () => {
			alive = false;
		};
	}, [supabase, businessId, products]);

	return pending || (found?.businessId === businessId && !!found?.has);
};
