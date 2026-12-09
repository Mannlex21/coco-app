import { useEffect, useState } from "react";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Pedido entregado de este negocio que la persona aún no califica (el más reciente), o null.
 * Solo quien ya pidió puede calificar un negocio: la calificación se deja desde ese pedido.
 */
export const useUnratedOrder = (businessId: string) => {
	const supabase = useSupabaseContext();
	const orders = useOrderStore((s) => s.orders);
	const [orderId, setOrderId] = useState<string | null>(null);

	useEffect(() => {
		const delivered = orders.filter((o) => o.businessId === businessId && o.status === "delivered" && o.kind !== "errand");
		if (delivered.length === 0) return setOrderId(null);
		let cancelled = false;
		supabase
			.from("order_reviews")
			.select("order_id")
			.in("order_id", delivered.map((o) => o.id))
			.then(({ data, error }) => {
				if (cancelled || error) return;
				const rated = new Set((data ?? []).map((r) => r.order_id));
				setOrderId(delivered.find((o) => !rated.has(o.id))?.id ?? null);
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, orders, businessId]);

	return orderId;
};
