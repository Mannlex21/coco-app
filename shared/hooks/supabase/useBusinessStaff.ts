import { useCallback, useState } from "react";
import type {
	BusinessActivityEntry,
	BusinessStaffMember,
	StaffNotifyTopic,
	StaffPermission,
	WeeklySchedule,
} from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

const STAFF_SELECT =
	"id, user_id, status, permissions, notify, schedule, created_at, user:users!business_staff_user_id_fkey(name, phone)";

/** Equipo del negocio activo (lo usa el dueño: RLS no deja ver el equipo a un trabajador). */
export const useBusinessStaff = () => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const [staff, setStaff] = useState<BusinessStaffMember[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const fetchStaff = useCallback(async () => {
		if (!businessId) return;
		setLoading(true);
		setError(null);
		try {
			const { data, error: queryError } = await supabase
				.from(TABLES.BUSINESS_STAFF)
				.select(STAFF_SELECT)
				.eq("business_id", businessId)
				.order("created_at", { ascending: false });
			if (queryError) throw queryError;
			setStaff(
				(data ?? []).map((row: any) => ({
					id: row.id,
					userId: row.user_id,
					name: row.user?.name || "Trabajador",
					phone: row.user?.phone ?? "",
					status: row.status,
					permissions: row.permissions ?? {},
					notify: row.notify ?? {},
					schedule: row.schedule ?? null,
					createdAt: new Date(row.created_at),
				})),
			);
		} catch (err: any) {
			console.error("Error fetching staff:", err);
			setError(friendlyMessage(err.message) || "No se pudo cargar el equipo");
		} finally {
			setLoading(false);
		}
	}, [supabase, businessId]);

	// Canjea el código del trabajador: crea una invitación pendiente que él debe aceptar.
	const inviteByCode = useCallback(
		async (code: string) => {
			if (!businessId) throw new Error("No hay un negocio activo");
			const { data, error: rpcError } = await supabase.rpc("invite_staff_by_code", {
				p_business_id: businessId,
				p_code: code,
			});
			if (rpcError) throw rpcError;
			if (!data) throw new Error("Código inválido o vencido");
			await fetchStaff();
		},
		[supabase, businessId, fetchStaff],
	);

	const saveAccess = useCallback(
		async (
			linkId: string,
			permissions: Partial<Record<StaffPermission, boolean>>,
			notify: Partial<Record<StaffNotifyTopic, boolean>>,
			schedule: WeeklySchedule | null,
		) => {
			const { error: rpcError } = await supabase.rpc("business_set_staff_access", {
				p_link_id: linkId,
				p_permissions: permissions,
				p_notify: notify,
				p_schedule: schedule as any,
			});
			if (rpcError) throw rpcError;
			await fetchStaff();
		},
		[supabase, fetchStaff],
	);

	// Quita a un trabajador activo o cancela una invitación pendiente.
	const removeStaff = useCallback(
		async (linkId: string) => {
			const { error: deleteError } = await supabase.from(TABLES.BUSINESS_STAFF).delete().eq("id", linkId);
			if (deleteError) throw deleteError;
			setStaff((prev) => prev.filter((s) => s.id !== linkId));
		},
		[supabase],
	);

	const fetchActivity = useCallback(
		async (limit = 100): Promise<BusinessActivityEntry[]> => {
			if (!businessId) return [];
			const { data, error: queryError } = await supabase
				.from(TABLES.BUSINESS_ACTIVITY)
				.select("id, actor_name, action, order_id, detail, created_at")
				.eq("business_id", businessId)
				.order("created_at", { ascending: false })
				.limit(limit);
			if (queryError) throw queryError;
			return (data ?? []).map((row: any) => ({
				id: row.id,
				actorName: row.actor_name ?? "Sistema",
				action: row.action,
				orderId: row.order_id,
				detail: row.detail ?? {},
				createdAt: new Date(row.created_at),
			}));
		},
		[supabase, businessId],
	);

	return { staff, loading, error, fetchStaff, inviteByCode, saveAccess, removeStaff, fetchActivity };
};
