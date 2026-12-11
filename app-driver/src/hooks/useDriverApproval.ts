import { useCallback, useEffect, useState } from "react";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

export type DriverApproval = "pending" | "approved" | "rejected";

/** Estado de la solicitud de repartidor (la revisa el administrador). Sin ser `approved` no se puede ir En línea. */
export const useDriverApproval = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const [approval, setApproval] = useState<DriverApproval | null>(null);
	const [reason, setReason] = useState<string | null>(null);

	const reload = useCallback(async () => {
		if (!userId) return;
		const { data, error } = await supabase
			.from("user_roles")
			.select("approval, reject_reason")
			.eq("user_id", userId)
			.eq("role", "driver")
			.maybeSingle();
		if (error) {
			console.error("Error cargando la aprobación:", error);
			return;
		}
		setApproval((data?.approval as DriverApproval | undefined) ?? null);
		setReason(data?.reject_reason ?? null);
	}, [supabase, userId]);

	useEffect(() => {
		reload();
	}, [reload]);

	return { approval, reason, reload };
};
