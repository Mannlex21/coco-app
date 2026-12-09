import { useCallback, useState } from "react";
import type { Json } from "@coco/shared/core/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
	BusinessDriver,
	WeeklySchedule,
} from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

const DRIVER_SELECT =
	"id, driver_id, status, paused, schedule, max_active_orders, created_at, driver:users!business_drivers_driver_id_fkey(name, phone)";

// RLS: el dueño ve sus vínculos y, por users_select_related, el nombre y teléfono
// de cada repartidor (invitado o activo).
export const fetchBusinessDrivers = async (
	supabase: SupabaseClient,
	businessId: string,
): Promise<BusinessDriver[]> => {
	const { data, error } = await supabase
		.from(TABLES.BUSINESS_DRIVERS)
		.select(DRIVER_SELECT)
		.eq("business_id", businessId)
		.order("created_at", { ascending: false });
	if (error) throw error;

	return (data ?? []).map((row: any) => ({
		id: row.id,
		driverId: row.driver_id,
		name: row.driver?.name || "Repartidor",
		phone: row.driver?.phone ?? "",
		status: row.status,
		paused: row.paused,
		schedule: row.schedule ?? null,
		maxActiveOrders: row.max_active_orders ?? 1,
		createdAt: new Date(row.created_at),
	}));
};

// Repartidor activo en otro negocio del mismo dueño; se puede invitar sin código.
export interface OtherBusinessDriver {
	driverId: string;
	name: string;
	phone: string;
	businessName: string;
}

export const useBusinessDrivers = () => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((state) => state.activeBusiness?.id);

	const [drivers, setDrivers] = useState<BusinessDriver[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const fetchDrivers = useCallback(async () => {
		if (!businessId) return;
		setLoading(true);
		setError(null);
		try {
			setDrivers(await fetchBusinessDrivers(supabase, businessId));
		} catch (err: any) {
			console.error("Error fetching drivers:", err);
			setError(friendlyMessage(err.message) || "No se pudieron cargar los repartidores");
		} finally {
			setLoading(false);
		}
	}, [supabase, businessId]);

	// Canjea el código del repartidor: crea una invitación pendiente que él debe aceptar.
	const inviteByCode = useCallback(
		async (code: string) => {
			if (!businessId) throw new Error("No hay un negocio activo");
			const { data, error: rpcError } = await supabase.rpc(
				"invite_driver_by_code",
				{ p_business_id: businessId, p_code: code },
			);
			if (rpcError) throw rpcError;
			// La base devuelve null (y cuenta el intento) cuando el código no existe o venció.
			if (!data) throw new Error("Código inválido o vencido");
			await fetchDrivers();
		},
		[supabase, businessId, fetchDrivers],
	);

	// Repartidores activos en mis otros negocios que aún no están vinculados a este.
	const fetchOtherDrivers = useCallback(async (): Promise<
		OtherBusinessDriver[]
	> => {
		if (!businessId) return [];
		const [{ data, error: queryError }, current] = await Promise.all([
			supabase
				.from(TABLES.BUSINESS_DRIVERS)
				.select(
					"driver_id, driver:users!business_drivers_driver_id_fkey(name, phone), business:businesses(name)",
				)
				.eq("status", "active")
				.neq("business_id", businessId),
			fetchBusinessDrivers(supabase, businessId),
		]);
		if (queryError) throw queryError;

		const linked = new Set(current.map((d) => d.driverId));
		const unique = new Map<string, OtherBusinessDriver>();
		for (const row of (data ?? []) as any[]) {
			if (linked.has(row.driver_id) || unique.has(row.driver_id))
				continue;
			unique.set(row.driver_id, {
				driverId: row.driver_id,
				name: row.driver?.name || "Repartidor",
				phone: row.driver?.phone ?? "",
				businessName: row.business?.name ?? "otro negocio",
			});
		}
		return [...unique.values()];
	}, [supabase, businessId]);

	// Invita sin código a un repartidor de otro negocio mío; también debe aceptar.
	const inviteExisting = useCallback(
		async (driverId: string) => {
			if (!businessId) throw new Error("No hay un negocio activo");
			const { error: rpcError } = await supabase.rpc(
				"invite_existing_driver",
				{ p_business_id: businessId, p_driver_id: driverId },
			);
			if (rpcError) throw rpcError;
		},
		[supabase, businessId],
	);

	// Quita un repartidor activo o cancela una invitación pendiente.
	const removeDriver = useCallback(
		async (linkId: string) => {
			const { error: deleteError } = await supabase
				.from(TABLES.BUSINESS_DRIVERS)
				.delete()
				.eq("id", linkId);
			if (deleteError) throw deleteError;
			setDrivers((prev) => prev.filter((d) => d.id !== linkId));
		},
		[supabase],
	);

	// Pausa o reanuda al repartidor y fija su horario (null = sin horario fijo) y su límite de
	// pedidos en curso (lo usa la asignación automática).
	const updateDriver = useCallback(
		async (
			linkId: string,
			paused: boolean,
			schedule: WeeklySchedule | null,
			maxActiveOrders: number,
		) => {
			const { error: rpcError } = await supabase.rpc(
				"update_business_driver",
				{
					p_link_id: linkId,
					p_paused: paused,
					p_schedule: schedule as unknown as Json,
					p_max_active_orders: maxActiveOrders,
				},
			);
			if (rpcError) throw rpcError;
			setDrivers((prev) =>
				prev.map((d) =>
					d.id === linkId
						? { ...d, paused, schedule, maxActiveOrders }
						: d,
				),
			);
		},
		[supabase],
	);

	return {
		drivers,
		loading,
		error,
		fetchDrivers,
		fetchOtherDrivers,
		inviteByCode,
		inviteExisting,
		removeDriver,
		updateDriver,
	};
};
