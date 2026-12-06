import { useEffect, useRef } from "react";
import { AppState, Vibration } from "react-native";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	fetchDriverAvailability,
	fetchDriverLinks,
	fetchDriverOrder,
	fetchDriverOrders,
} from "./driverData";
import { useDriverStore } from "./useDriverStore";

const OFFER_VIBRATION = [0, 300, 150, 300];
// Una oferta que tomó otro repartidor no avisa por realtime (el pedido deja de ser visible
// para este usuario), así que también se recarga cada cierto tiempo.
const REFRESH_INTERVAL_MS = 45_000;

/**
 * Mantiene el store del repartidor sincronizado: pedidos (propios y ofertas), vínculos con
 * negocios y disponibilidad. Carga inicial, Realtime (orders y order_offers, ambas filtradas
 * por RLS; business_drivers) y recarga al volver a primer plano. Montar una sola vez.
 */
export const useDriverSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);
	const store = useDriverStore;
	const syncing = useRef(false);

	useEffect(() => {
		if (!userId) return;

		const loadOrders = async () => {
			try {
				store.getState().setOrders(await fetchDriverOrders(supabase));
			} catch (err) {
				console.error("Error cargando pedidos:", err);
			}
		};
		const loadLinks = async () => {
			try {
				store
					.getState()
					.setLinks(await fetchDriverLinks(supabase, userId));
			} catch (err) {
				console.error("Error cargando vínculos:", err);
			}
		};
		const loadAll = async () => {
			if (syncing.current) return;
			syncing.current = true;
			try {
				const [availability] = await Promise.all([
					fetchDriverAvailability(supabase, userId).catch((err) => {
						console.error("Error cargando disponibilidad:", err);
						return null;
					}),
					loadOrders(),
					loadLinks(),
				]);
				if (availability) {
					store
						.getState()
						.setAvailability(
							availability.isOnline,
							availability.independentMode,
						);
				}
			} finally {
				syncing.current = false;
				store.getState().markLoaded();
			}
		};
		const refreshOrder = async (orderId: string) => {
			try {
				const order = await fetchDriverOrder(supabase, orderId);
				if (order) store.getState().upsertOrder(order);
				else store.getState().removeOrder(orderId);
			} catch (err) {
				console.error("Error actualizando pedido:", err);
			}
		};

		loadAll();

		const channel = supabase
			.channel(`driver:${userId}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: TABLES.ORDERS },
				(payload) => {
					if (payload.eventType === "DELETE") return;
					refreshOrder((payload.new as { id: string }).id);
				},
			)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "order_offers",
					filter: `driver_id=eq.${userId}`,
				},
				(payload) => {
					if (payload.eventType === "DELETE") return;
					// INSERT = oferta nueva; UPDATE = el pedido se cerró (lo tomó otro, se
					// canceló) o se reabrió: al recargarlo sale de la lista o vuelve a entrar.
					if (payload.eventType === "INSERT" && store.getState().isOnline) {
						Vibration.vibrate(OFFER_VIBRATION);
					}
					refreshOrder((payload.new as { order_id: string }).order_id);
				},
			)
			// A un repartidor propio le quitan un pedido: la fila de orders deja de ser suya y no
			// genera evento, así que la base toca orders_changed_at en esta fila (migración 2600).
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "driver_availability",
					filter: `driver_id=eq.${userId}`,
				},
				loadOrders,
			)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: TABLES.BUSINESS_DRIVERS,
					filter: `driver_id=eq.${userId}`,
				},
				loadLinks,
			)
			.subscribe();

		const appStateSub = AppState.addEventListener("change", (state) => {
			if (state === "active") loadAll();
		});
		const interval = setInterval(loadOrders, REFRESH_INTERVAL_MS);

		return () => {
			clearInterval(interval);
			appStateSub.remove();
			supabase.removeChannel(channel);
			store.getState().reset();
		};
	}, [supabase, userId, store]);
};
