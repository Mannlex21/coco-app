import { useCallback } from "react";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	fetchDriverLinks,
	fetchDriverOrder,
	fetchDriverOrders,
} from "./driverData";
import { useDriverStore, type DriverOrder } from "./useDriverStore";

/** Acciones del repartidor; cada una deja el store al día al terminar. */
export const useDriverActions = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);

	const refreshOrder = useCallback(
		async (orderId: string) => {
			const order = await fetchDriverOrder(supabase, orderId);
			const store = useDriverStore.getState();
			if (order) store.upsertOrder(order);
			else store.removeOrder(orderId);
			return order;
		},
		[supabase],
	);

	const refreshLinks = useCallback(async () => {
		if (!userId) return;
		useDriverStore
			.getState()
			.setLinks(await fetchDriverLinks(supabase, userId));
	}, [supabase, userId]);

	// Una acción sobre un pedido que otro ya cambió (el negocio lo canceló, lo tomó otro)
	// no debe fallar en silencio: se recarga y se avisa.
	const orderChanged = async (orderId: string): Promise<never> => {
		await refreshOrder(orderId);
		throw new Error(
			"El pedido cambió de estado. Revisa su información actualizada.",
		);
	};

	const advance = async (
		orderId: string,
		from: DriverOrder["status"],
		to: DriverOrder["status"],
	) => {
		const { data, error } = await supabase
			.from(TABLES.ORDERS)
			.update({ status: to })
			.eq("id", orderId)
			.eq("status", from)
			.select("id")
			.maybeSingle();
		if (error) throw error;
		if (!data) return orderChanged(orderId);
		await refreshOrder(orderId);
	};

	// Primero en aceptar se queda el pedido (la base valida disponibilidad y turno).
	const acceptOffer = async (orderId: string) => {
		const { error } = await supabase.rpc("accept_independent_order", {
			p_order_id: orderId,
		});
		if (error) {
			await refreshOrder(orderId).catch(() => null);
			throw error;
		}
		await refreshOrder(orderId);
	};

	const startDelivery = (orderId: string) =>
		advance(orderId, "assigned", "in_transit");

	// Al entregar la base marca el pedido como pagado (efectivo).
	const confirmDelivery = (orderId: string) =>
		advance(orderId, "in_transit", "delivered");

	const releaseOrder = async (orderId: string) => {
		const { error } = await supabase.rpc("driver_release_order", {
			p_order_id: orderId,
		});
		if (error) {
			await refreshOrder(orderId).catch(() => null);
			throw error;
		}
		await refreshOrder(orderId);
	};

	const saveAvailability = async (
		patch: { is_online?: boolean; independent_mode?: boolean },
	) => {
		if (!userId) return;
		const store = useDriverStore.getState();
		const previous = {
			online: store.isOnline,
			independent: store.independentMode,
		};
		const next = {
			is_online: patch.is_online ?? previous.online,
			independent_mode: patch.independent_mode ?? previous.independent,
		};
		store.setAvailability(next.is_online, next.independent_mode);
		const { error } = await supabase.from("driver_availability").upsert(
			{
				driver_id: userId,
				...next,
				updated_at: new Date().toISOString(),
			},
			{ onConflict: "driver_id" },
		);
		if (error) {
			store.setAvailability(previous.online, previous.independent);
			throw error;
		}
		// Al ponerse en línea la base le abre las ofertas que ya estaban esperando.
		if (next.is_online) {
			store.setOrders(await fetchDriverOrders(supabase));
		}
	};

	const setOnline = (value: boolean) =>
		saveAvailability({ is_online: value });
	const setIndependentMode = (value: boolean) =>
		saveAvailability({ independent_mode: value });

	const respondInvitation = async (linkId: string, accept: boolean) => {
		const { error } = await supabase.rpc("respond_driver_invitation", {
			p_id: linkId,
			p_accept: accept,
		});
		await refreshLinks();
		if (error) throw error;
	};

	const leaveBusiness = async (linkId: string) => {
		const { error } = await supabase
			.from(TABLES.BUSINESS_DRIVERS)
			.delete()
			.eq("id", linkId);
		if (error) throw error;
		await refreshLinks();
	};

	const generateCode = async (): Promise<string> => {
		const { data, error } = await supabase.rpc("generate_driver_code");
		if (error) throw error;
		return data as string;
	};

	return {
		refreshOrder,
		acceptOffer,
		startDelivery,
		confirmDelivery,
		releaseOrder,
		setOnline,
		setIndependentMode,
		respondInvitation,
		leaveBusiness,
		generateCode,
	};
};
