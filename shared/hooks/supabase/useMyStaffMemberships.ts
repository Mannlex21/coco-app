import { useCallback, useEffect, useRef } from "react";
import type { MyStaffMembership } from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useStaffAccessStore } from "@coco/shared/hooks/useStaffAccess";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Mis vínculos como trabajador (invitaciones, activos, suspendidos). `sync` = true monta la suscripción
 * realtime (una vez, en el navegador principal) para que un cambio de permisos se vea al instante.
 */
export const useMyStaffMemberships = ({ sync = false }: { sync?: boolean } = {}) => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const memberships = useStaffAccessStore((s) => s.memberships);
	const setMemberships = useStaffAccessStore((s) => s.setMemberships);
	const resetMemberships = useStaffAccessStore((s) => s.reset);
	const channelSuffix = useRef(Math.random().toString(36).slice(2, 10));

	const refresh = useCallback(async () => {
		if (!userId) {
			resetMemberships();
			return;
		}
		const { data, error } = await supabase
			.from(TABLES.BUSINESS_STAFF)
			.select("id, business_id, status, permissions, schedule, suspended_note, business:businesses(name, timezone)")
			.eq("user_id", userId)
			.order("created_at", { ascending: true });
		if (error) {
			console.error("Error cargando mis vínculos de trabajador:", error);
			return;
		}
		setMemberships(
			(data ?? []).map((row: any) => ({
				id: row.id,
				businessId: row.business_id,
				businessName: row.business?.name ?? "Negocio",
				timezone: row.business?.timezone ?? "America/Mexico_City",
				schedule: row.schedule ?? null,
				status: row.status,
				permissions: row.permissions ?? {},
				suspendedNote: row.suspended_note ?? null,
			})),
		);
	}, [supabase, userId, setMemberships, resetMemberships]);

	useEffect(() => {
		if (!sync) return;
		if (!userId) {
			resetMemberships();
			return;
		}
		refresh();
		const channel = supabase
			.channel(`my-staff:${userId}:${channelSuffix.current}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: TABLES.BUSINESS_STAFF, filter: `user_id=eq.${userId}` },
				() => refresh(),
			)
			.subscribe();
		return () => {
			supabase.removeChannel(channel);
		};
	}, [sync, supabase, userId, refresh, resetMemberships]);

	const respond = useCallback(
		async (linkId: string, accept: boolean) => {
			const { error } = await supabase.rpc("respond_staff_invitation", { p_link_id: linkId, p_accept: accept });
			await refresh();
			if (error) throw error;
		},
		[supabase, refresh],
	);

	const leave = useCallback(
		async (linkId: string) => {
			const { error } = await supabase.from(TABLES.BUSINESS_STAFF).delete().eq("id", linkId);
			await refresh();
			if (error) throw error;
		},
		[supabase, refresh],
	);

	const generateCode = useCallback(async (): Promise<string> => {
		const { data, error } = await supabase.rpc("generate_staff_code");
		if (error) throw error;
		return data as string;
	}, [supabase]);

	return { memberships, refresh, respond, leave, generateCode };
};
