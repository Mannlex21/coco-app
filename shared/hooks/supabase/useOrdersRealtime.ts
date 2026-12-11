import { useEffect, useRef } from "react";
import { AppState, Vibration } from "react-native";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useOrders } from "@coco/shared/hooks/supabase/useOrders";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

const NEW_ORDER_VIBRATION = [0, 300, 150, 300];

/**
 * Mantiene el store de pedidos sincronizado para el negocio activo: carga inicial,
 * suscripcion Realtime (orders + order_items, ambas filtradas por RLS) y recarga al
 * volver la app a primer plano. Montar una sola vez, en el navegador principal.
 */
export const useOrdersRealtime = () => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((state) => state.activeBusiness?.id);
	const clearOrders = useOrderStore((state) => state.clearOrders);
	const markLoaded = useOrderStore((state) => state.markLoaded);
	const { fetchOrders, refreshOrder } = useOrders();

	// Los handlers cambian de identidad en cada render; la suscripcion no debe reiniciarse.
	const handlers = useRef({ fetchOrders, refreshOrder });
	useEffect(() => {
		handlers.current = { fetchOrders, refreshOrder };
	});

	useEffect(() => {
		if (!businessId) return;

		clearOrders();
		// Con o sin error la carga inicial termina: la pantalla de arranque no debe quedarse esperando.
		Promise.resolve(handlers.current.fetchOrders()).finally(markLoaded);

		const safeRefresh = (orderId: string) =>
			handlers.current
				.refreshOrder(orderId)
				.catch((err) => console.error("Error refreshing order:", err));

		const channel = supabase
			.channel(`business-orders:${businessId}`)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: TABLES.ORDERS,
					filter: `business_id=eq.${businessId}`,
				},
				(payload) => {
					if (payload.eventType === "DELETE") return;
					if (
						payload.eventType === "INSERT" &&
						payload.new.status === "pending"
					) {
						Vibration.vibrate(NEW_ORDER_VIBRATION);
					}
					safeRefresh(payload.new.id);
				},
			)
			// Los items se insertan despues de la orden: sin esto un pedido nuevo llegaria vacio.
			.on(
				"postgres_changes",
				{ event: "INSERT", schema: "public", table: TABLES.ORDER_ITEMS },
				(payload) => safeRefresh(payload.new.order_id),
			)
			.subscribe();

		const appStateSub = AppState.addEventListener("change", (state) => {
			if (state === "active") handlers.current.fetchOrders();
		});

		return () => {
			appStateSub.remove();
			supabase.removeChannel(channel);
		};
	}, [supabase, businessId, clearOrders, markLoaded]);
};
