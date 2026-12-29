import { sendPreciseLocation } from "@/services/locationTask";
import { useCallback } from "react";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	fetchDriverLinks,
	fetchDriverOrder,
	fetchDriverOrders,
	fetchDriverStats,
	fetchHistoryPage,
} from "./driverData";
import { useDriverStore, type DriverOrder } from "./useDriverStore";

/** Acciones del repartidor; cada una deja el store al día al terminar. */
/** Motivos de «Reportar un problema»; los valida driver_report_problem según el tipo de pedido. */
export type ProblemKind =
	| "client_unreachable"
	| "wrong_address"
	| "business_delay"
	| "place_closed"
	| "not_available"
	| "not_enough_money"
	| "other";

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

	// Se le oculta solo a él; los demás repartidores la siguen viendo.
	const rejectOffer = async (orderId: string) => {
		const { error } = await supabase.rpc("driver_reject_offer", { p_order_id: orderId });
		if (error) throw error;
		useDriverStore.getState().removeOrder(orderId);
	};

	const startDelivery = (orderId: string) =>
		advance(orderId, "assigned", "in_transit");

	// La base valida el PIN (si se exige) y marca el pedido como pagado (efectivo).
	// Devuelve false si el PIN es incorrecto; lanza si no se pudo confirmar.
	const confirmDelivery = async (orderId: string, pin?: string) => {
		await sendPreciseLocation();
		const { data, error } = await supabase.rpc("confirm_delivery", {
			p_order_id: orderId,
			p_pin: pin,
		});
		if (error) {
			await refreshOrder(orderId).catch(() => null);
			throw error;
		}
		if (data === false) return false;
		await refreshOrder(orderId);
		fetchDriverStats(supabase)
			.then((stats) => useDriverStore.getState().setStats(stats))
			.catch(() => {});
		return true;
	};

	// Propone otra tarifa para un mandado; el cliente la acepta o la rechaza.
	const counterOffer = async (orderId: string, amount: number) => {
		const { error } = await supabase.rpc("driver_counteroffer", {
			p_order_id: orderId,
			p_amount: amount,
		});
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	const withdrawCounterOffer = async (orderId: string) => {
		const { error } = await supabase.rpc("driver_withdraw_counteroffer", {
			p_order_id: orderId,
		});
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	// Mandado "paso por el dinero": confirma que ya recogió el adelanto con el cliente.
	const collectAdvance = async (orderId: string) => {
		const { error } = await supabase.rpc("driver_collect_advance", {
			p_order_id: orderId,
		});
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	// Mandado: «Iniciar mandado» activa el candado; después se completa parada por parada.
	const startErrand = async (orderId: string) => {
		const { error } = await supabase.rpc("driver_errand_start", { p_order: orderId });
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	const completeStop = async (orderId: string, position: number) => {
		const { error } = await supabase.rpc("driver_errand_advance", { p_order: orderId, p_position: position });
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	const respondCancel = async (orderId: string, accept: boolean) => {
		const { error } = await supabase.rpc("driver_errand_cancel_respond", { p_order: orderId, p_accept: accept });
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	// Rendicion del efectivo: marca que ya se lo entrego al negocio (el negocio lo confirma despues).
	const handCash = async (orderIds: string[]) => {
		const { error } = await supabase.rpc("driver_hand_cash", {
			p_orders: orderIds,
		});
		await Promise.all(orderIds.map((id) => refreshOrder(id).catch(() => null)));
		if (error) throw error;
	};

	// Problema de dinero con la rendicion (monto, no se entrego): lo revisa el administrador.
	const reportCashProblem = async (orderId: string, kind: string, note?: string) => {
		const { error } = await supabase.rpc("report_cash_problem", {
			p_order_id: orderId,
			p_kind: kind,
			p_note: note,
		});
		await refreshOrder(orderId).catch(() => null);
		if (error) throw error;
	};

	const releaseOrder = async (orderId: string, reason: string) => {
		const { error } = await supabase.rpc("driver_release_order", {
			p_order_id: orderId,
			p_reason: reason,
		});
		if (error) {
			await refreshOrder(orderId).catch(() => null);
			throw error;
		}
		await refreshOrder(orderId);
	};

	// Mandado con PIN que no se puede dar: el reporte llega a soporte, que puede liberarlo.
	const reportPinProblem = async (orderId: string, note: string) => {
		const { error } = await supabase.rpc("driver_report_pin_problem", { p_order: orderId, p_note: note });
		if (error) throw error;
	};

	const reportProblem = async (
		orderId: string,
		kind: ProblemKind,
		note?: string,
	) => {
		const { error } = await supabase.rpc("driver_report_problem", {
			p_order_id: orderId,
			p_kind: kind,
			p_note: note,
		});
		if (error) throw error;
	};

	const loadMoreHistory = async () => {
		const store = useDriverStore.getState();
		if (store.historyDone) return;
		const loaded = store.orders.filter(
			(o) => o.status === "delivered" || o.status === "cancelled",
		).length;
		const { orders, done } = await fetchHistoryPage(supabase, loaded);
		store.appendOrders(orders);
		store.setHistoryDone(done);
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
			const { orders, historyDone } = await fetchDriverOrders(supabase);
			store.setOrders(orders, historyDone);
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
		refreshLinks,
		acceptOffer,
		rejectOffer,
		startDelivery,
		confirmDelivery,
		reportPinProblem,
		counterOffer,
		withdrawCounterOffer,
		collectAdvance,
		startErrand,
		completeStop,
		respondCancel,
		releaseOrder,
		handCash,
		reportCashProblem,
		reportProblem,
		loadMoreHistory,
		setOnline,
		setIndependentMode,
		respondInvitation,
		leaveBusiness,
		generateCode,
	};
};
