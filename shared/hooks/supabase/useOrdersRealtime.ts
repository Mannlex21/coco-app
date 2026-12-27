import { useEffect, useRef } from "react";
import { AppState, Vibration } from "react-native";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useOrders } from "@coco/shared/hooks/supabase/useOrders";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { onRejoin } from "@coco/shared/utils/onRejoin";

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

		// Basta con el pedido: al entrar sus artículos la base lo actualiza (totales) y llega otro aviso.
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
					// Con tarjeta el pedido no existe para el negocio hasta que se cobra: suena entonces, no al crearse.
					const arrived =
						payload.new.payment_method === "card"
							? !!payload.new.card_paid_at && !useOrderStore.getState().orders.some((o) => o.id === payload.new.id)
							: payload.eventType === "INSERT";
					if (arrived && payload.new.status === "pending") Vibration.vibrate(NEW_ORDER_VIBRATION);
					safeRefresh(payload.new.id);
				},
			)
			.subscribe(onRejoin(() => handlers.current.fetchOrders()));

		const appStateSub = AppState.addEventListener("change", (state) => {
			if (state === "active") handlers.current.fetchOrders();
		});

		return () => {
			appStateSub.remove();
			supabase.removeChannel(channel);
		};
	}, [supabase, businessId, clearOrders, markLoaded]);
};
