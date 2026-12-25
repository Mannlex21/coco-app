import { useState, useCallback } from "react";
import type { Tables } from "@coco/shared/core/database.types";
import { mapOrder, type OrderItemRow } from "@coco/shared/core/mappers";
import { Order } from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { fetchBusinessDrivers } from "@coco/shared/hooks/supabase/useBusinessDrivers";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { isOnShift } from "@coco/shared/utils/weeklySchedule";
import { fetchAllRows } from "@coco/shared/utils/fetchAllRows";

const ORDER_SELECT = "*, order_items(*, products(name)), order_offers(count)";
// Tope solo para lo ya cerrado. Lo que sigue abierto (o con un apartado por devolver) se trae completo.
const HISTORY_LIMIT = 200;
const OPEN = "status.in.(pending,accepted,assigned,in_transit),deposit_refund.eq.pending";
// Un pedido con tarjeta no existe para el negocio hasta que se cobra.
export const PAID_OR_CASH = "payment_method.eq.cash,card_paid_at.not.is.null";

type OrderRow = Tables<"orders"> & {
	order_items: OrderItemRow[] | null;
	order_offers: { count: number }[] | null;
};

export interface OwnDriver {
	id: string;
	name: string;
	phone: string;
	onShift: boolean; // dentro del horario del vínculo (la base no lo exige: es un aviso para el dueño)
}

export const useOrders = () => {
	const supabase = useSupabaseContext();
	const { activeBusiness } = useAppStore();
	const businessId = activeBusiness?.id;
	const timezone = activeBusiness?.timezone ?? "America/Mexico_City";
	const orders = useOrderStore((state) => state.orders);
	const setOrders = useOrderStore((state) => state.setOrders);
	const upsertOrder = useOrderStore((state) => state.upsertOrder);

	const [loadings, setLoadings] = useState({
		fetch: false,
		refresh: false,
		action: false,
	});
	const [error, setError] = useState<string | null>(null);

	const setFunctionLoading = useCallback(
		(key: "fetch" | "refresh" | "action", value: boolean) => {
			setLoadings((prev) => ({ ...prev, [key]: value }));
		},
		[],
	);

	// Nombre y teléfono de repartidor (propio o independiente que tomó el pedido).
	// RLS (users_select_related) permite verlos al dueño del negocio.
	const fetchDriverNames = useCallback(
		async (rows: OrderRow[]) => {
			const ids = [
				...new Set(rows.map((r) => r.driver_id).filter(Boolean)),
			] as string[];
			if (ids.length === 0) return new Map<string, { name: string; phone: string }>();

			const { data, error: usersError } = await supabase
				.from("users")
				.select("id, name, phone")
				.in("id", ids);
			if (usersError) throw usersError;

			return new Map(
				(data ?? []).map((u) => [u.id, { name: u.name ?? "", phone: u.phone ?? "" }]),
			);
		},
		[supabase],
	);

	const hydrate = useCallback(
		async (rows: OrderRow[]): Promise<Order[]> => {
			const names = await fetchDriverNames(rows);
			return rows.map((row) => {
				const driver = row.driver_id ? names.get(row.driver_id) : undefined;
				return {
					...mapOrder(
						row,
						row.order_items ?? [],
						driver?.name,
						row.order_offers?.[0]?.count ?? 0,
					),
					driverPhone: driver?.phone || undefined,
				};
			});
		},
		[fetchDriverNames],
	);

	const fetchOrders = useCallback(async () => {
		if (!businessId) return;

		setFunctionLoading("fetch", true);
		setError(null);
		try {
			const mine = () =>
				supabase
					.from(TABLES.ORDERS)
					.select(ORDER_SELECT)
					.eq("business_id", businessId)
					.or(PAID_OR_CASH)
					.order("created_at", { ascending: false });
			const [open, closed] = await Promise.all([
				fetchAllRows((from, to) => mine().or(OPEN).order("id").range(from, to)),
				mine().in("status", ["delivered", "cancelled"]).limit(HISTORY_LIMIT),
			]);

			const failed = open.error ?? closed.error;
			if (failed) throw failed;

			// Un apartado por devolver sale en las dos consultas.
			const byId = new Map([...open.data, ...(closed.data ?? [])].map((r) => [r.id, r]));
			const rows = [...byId.values()].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
			setOrders(await hydrate(rows as unknown as OrderRow[]));
		} catch (err: any) {
			console.error("Error fetching orders:", err);
			setError(friendlyMessage(err.message) || "No se pudieron cargar los pedidos");
		} finally {
			setFunctionLoading("fetch", false);
		}
	}, [supabase, businessId, setOrders, hydrate, setFunctionLoading]);

	// Recarga un solo pedido (con sus items) y lo deja en el store.
	const refreshOrder = useCallback(
		async (orderId: string) => {
			const { data, error: supabaseError } = await supabase
				.from(TABLES.ORDERS)
				.select(ORDER_SELECT)
				.eq("id", orderId)
				.or(PAID_OR_CASH)
				.maybeSingle();

			if (supabaseError) throw supabaseError;
			if (!data) return null;

			const [order] = await hydrate([data as unknown as OrderRow]);
			// Un dueño con varios negocios recibe eventos de todos: solo se guarda el activo.
			if (order.businessId !== businessId) return null;
			upsertOrder(order);
			return order;
		},
		[supabase, hydrate, upsertOrder, businessId],
	);

	const onRefresh = useCallback(async () => {
		setFunctionLoading("refresh", true);
		try {
			await fetchOrders();
		} finally {
			setFunctionLoading("refresh", false);
		}
	}, [fetchOrders, setFunctionLoading]);

	// Aplica un cambio sobre un pedido solo si sigue en alguno de los estados
	// esperados; evita pisar un cambio concurrente (cliente que cancela, repartidor que toma).
	const updateOrder = async (
		orderId: string,
		fromStatuses: Order["status"][],
		changes: Partial<Tables<"orders">>,
	) => {
		setFunctionLoading("action", true);
		try {
			const { data, error: supabaseError } = await supabase
				.from(TABLES.ORDERS)
				.update(changes)
				.eq("id", orderId)
				.in("status", fromStatuses)
				.select("id")
				.maybeSingle();

			if (supabaseError) throw supabaseError;
			if (!data) {
				await refreshOrder(orderId);
				throw new Error(
					"El pedido cambió de estado. Revisa su información actualizada.",
				);
			}
			await refreshOrder(orderId);
		} finally {
			setFunctionLoading("action", false);
		}
	};

	const acceptOrder = (orderId: string) =>
		updateOrder(orderId, ["pending"], { status: "accepted" });

	// Recogida en tienda o servicio: lo cierra el propio negocio (sin repartidor).
	const completeOrder = (orderId: string) =>
		updateOrder(orderId, ["accepted"], { status: "delivered" });

	// Cambia la fecha de una cita ya confirmada; la base avisa al cliente.
	const rescheduleService = async (orderId: string, at: Date) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc(
				"business_reschedule_service",
				{ p_order_id: orderId, p_at: at.toISOString() },
			);
			if (rpcError) throw rpcError;
			await refreshOrder(orderId);
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Propone otro horario: el cliente lo acepta o rechaza (si no responde, la cita se cancela y se devuelve el apartado).
	const proposeReschedule = async (orderId: string, at: Date) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc("business_propose_reschedule", {
				p_order_id: orderId,
				p_at: at.toISOString(),
			});
			if (rpcError) throw rpcError;
			await refreshOrder(orderId);
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Llamadas a funciones de la base sobre una cita; luego se recarga el pedido.
	const callOrderRpc = async (fn: string, args: Record<string, unknown>, orderId: string) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc(fn as any, args as any);
			if (rpcError) throw rpcError;
			await refreshOrder(orderId);
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Cierra una cita realizada; si el precio era aproximado se manda el monto final.
	const completeService = (orderId: string, finalAmount?: number) =>
		callOrderRpc(
			"business_complete_service",
			{ p_order_id: orderId, p_final_amount: finalAmount },
			orderId,
		);

	// Reporta a un cliente que no asistió a una cita sin apartado: sube las capturas y avisa a la plataforma.
	const reportNoShowClient = async (order: Order, reason: string, evidenceUris: string[]) => {
		const storage = new StorageRepository(supabase);
		const urls: string[] = [];
		for (let i = 0; i < evidenceUris.length; i++) {
			const { url, error: uploadError } = await storage.uploadPrivateImage(evidenceUris[i], "merchants", order.businessId, [
				"reports",
				order.id,
			], `evidence_${i}_${Date.now()}`);
			if (uploadError || !url) throw new Error(uploadError ?? "No se pudo subir una de las capturas.");
			urls.push(url);
		}
		const { error } = await supabase.rpc("business_report_client", {
			p_order_id: order.id,
			p_reason: reason.trim(),
			p_evidence_urls: urls,
		});
		if (error) throw error;
	};

	// El cliente no recuerda el PIN de entrega: el dueño lo libera y el repartidor confirma sin código.
	const releaseDeliveryPin = (orderId: string) =>
		callOrderRpc("business_release_delivery_pin", { p_order_id: orderId }, orderId);

	// Rendicion del efectivo: el negocio confirma que el repartidor independiente le entrego lo cobrado.
	const confirmCash = async (orderIds: string[]) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc("business_confirm_cash", { p_orders: orderIds });
			if (rpcError) throw rpcError;
			await Promise.all(orderIds.map((id) => refreshOrder(id)));
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Problema de dinero con la rendicion del efectivo: lo revisa el administrador.
	const reportCashProblem = (orderId: string, kind: string, note?: string) =>
		callOrderRpc("report_cash_problem", { p_order_id: orderId, p_kind: kind, p_note: note }, orderId);

	// El dueño confirma que recibió (o no) la transferencia del apartado.
	const setDepositPaid = (orderId: string, paid: boolean) =>
		callOrderRpc("business_set_deposit_paid", { p_order_id: orderId, p_paid: paid }, orderId);

	// El negocio devolvió el apartado por transferencia: sube el comprobante y lo marca devuelto.
	const confirmRefund = async (order: Order, evidenceUri: string) => {
		const { url, error: uploadError } = await new StorageRepository(supabase).uploadPrivateImage(
			evidenceUri,
			"merchants",
			order.businessId,
			["refunds", order.id],
		);
		if (uploadError || !url) throw new Error(uploadError ?? "No se pudo subir el comprobante.");
		await callOrderRpc("business_confirm_refund", { p_order_id: order.id, p_evidence_url: url }, order.id);
	};

	// El cliente cancela su cita. Devuelve 'pending' (se le devolverá el apartado), 'forfeited'
	// (lo pierde por cancelar tarde) o 'none' (no había apartado pagado).
	const cancelService = async (orderId: string, reason?: string) => {
		const { data, error: rpcError } = await supabase.rpc("client_cancel_service", {
			p_order_id: orderId,
			p_reason: reason,
		});
		if (rpcError) throw rpcError;
		await refreshOrder(orderId);
		return data as "pending" | "forfeited" | "none";
	};

	// El cliente reporta que no recibió la devolución de su apartado (la revisa el administrador).
	const reportService = async (orderId: string, reason: string) => {
		const { error: rpcError } = await supabase.rpc("client_report_service", {
			p_order_id: orderId,
			p_reason: reason,
		});
		if (rpcError) throw rpcError;
	};

	// El cliente no llegó a su cita: queda cancelada como inasistencia y se conserva el apartado.
	const markNoShow = (orderId: string) =>
		callOrderRpc("business_mark_no_show", { p_order_id: orderId }, orderId);

	const cancelOrder = (orderId: string, reason: string) =>
		updateOrder(orderId, ["pending", "accepted", "assigned"], {
			status: "cancelled",
			cancellation_reason: reason.trim(),
		});

	// El cliente pide cancelar de común acuerdo: el negocio acepta o rechaza.
	const respondCancelRequest = async (orderId: string, accept: boolean) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc("business_cancel_respond", { p_order: orderId, p_accept: accept });
			await refreshOrder(orderId);
			if (rpcError) throw rpcError;
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// El repartidor no entrega un pedido en camino: el negocio lo libera (para enviarlo de nuevo) o lo cancela.
	const reportTransitProblem = async (
		orderId: string,
		kind: "unreachable" | "not_delivered" | "too_late" | "other",
		action: "release" | "cancel",
		note?: string,
	) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc(
				"business_report_transit_problem",
				{ p_order_id: orderId, p_kind: kind, p_action: action, p_note: note },
			);
			await refreshOrder(orderId);
			if (rpcError) throw rpcError;
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Avisa a los independientes disponibles; el primero que acepte se queda el pedido. Con tarifas propias el
	// negocio fija lo que ofrece al repartidor (`price`); si no, se ofrece la tarifa del pedido.
	const offerToIndependents = async (orderId: string, price?: number) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc(
				"offer_order_to_independents",
				{ p_order_id: orderId, p_price: price },
			);
			if (rpcError) {
				// Si no había a quién ofrecerlo, la base lo anota (lo comprueba ella) y ya no cuenta contra el negocio.
				const { data: excused } = await supabase.rpc("business_record_no_drivers", { p_order_id: orderId });
				await refreshOrder(orderId);
				throw excused ? new Error(`${rpcError.message}. Si lo cancelas, no cuenta como cancelación tuya.`) : rpcError;
			}
			await refreshOrder(orderId);
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Asigna el pedido al repartidor propio disponible con menos pedidos en curso.
	const assignLeastBusyDriver = async (orderId: string) => {
		setFunctionLoading("action", true);
		try {
			const { error: rpcError } = await supabase.rpc("business_assign_least_busy", { p_order_id: orderId });
			await refreshOrder(orderId);
			if (rpcError) throw rpcError;
		} finally {
			setFunctionLoading("action", false);
		}
	};

	const assignOwnDriver = (orderId: string, driverId: string) =>
		updateOrder(orderId, ["accepted"], {
			status: "assigned",
			driver_id: driverId,
		});

	// El dueño que se quedó el pedido sale a entregarlo (assigned -> in_transit).
	const startOwnDelivery = (orderId: string) =>
		updateOrder(orderId, ["assigned"], { status: "in_transit" });

	// El dueño confirma la entrega con el PIN del cliente (si el pedido lo pide). false = PIN incorrecto.
	const confirmOwnDelivery = async (orderId: string, pin?: string) => {
		setFunctionLoading("action", true);
		try {
			const { data, error: rpcError } = await supabase.rpc("confirm_delivery", {
				p_order_id: orderId,
				p_pin: pin,
			});
			if (rpcError) throw rpcError;
			await refreshOrder(orderId);
			return !!data;
		} finally {
			setFunctionLoading("action", false);
		}
	};

	// Libera al repartidor: el pedido vuelve a estar disponible para independientes.
	const releaseDriver = (orderId: string) =>
		updateOrder(orderId, ["assigned"], { status: "accepted" });

	// Repartidores propios: los vinculados y ya aceptados por el repartidor.
	const fetchOwnDrivers = useCallback(async (): Promise<OwnDriver[]> => {
		if (!businessId) return [];
		const links = await fetchBusinessDrivers(supabase, businessId);
		return links
			.filter((l) => l.status === "active" && !l.paused)
			.map((l) => ({
				id: l.driverId,
				name: l.name,
				phone: l.phone,
				onShift: isOnShift(l.schedule, timezone),
			}))
			.sort((a, b) => Number(b.onShift) - Number(a.onShift));
	}, [supabase, businessId, timezone]);

	return {
		orders,
		loadings,
		error,
		fetchOrders,
		refreshOrder,
		onRefresh,
		acceptOrder,
		completeOrder,
		rescheduleService,
		proposeReschedule,
		setDepositPaid,
		markNoShow,
		confirmRefund,
		reportNoShowClient,
		cancelService,
		reportService,
		completeService,
		releaseDeliveryPin,
		confirmCash,
		reportCashProblem,
		cancelOrder,
		assignOwnDriver,
		startOwnDelivery,
		confirmOwnDelivery,
		offerToIndependents,
		assignLeastBusyDriver,
		reportTransitProblem,
		respondCancelRequest,
		releaseDriver,
		fetchOwnDrivers,
	};
};
