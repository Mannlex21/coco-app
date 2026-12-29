import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useIsOwner, usePermission, useStaffAccessStore } from "@coco/shared/hooks/useStaffAccess";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { call, requestId, useLive } from "@coco/shared/tables/api";
import type { Account, Floor, Line } from "@coco/shared/tables/logic";

/** Cuántas mesas tiene cada negocio (de eso depende que el dueño vea la pestaña). */
export const useTableCount = create<{ counts: Record<string, number>; set: (businessId: string, count: number) => void }>((set) => ({
	counts: {},
	set: (businessId, count) => set((s) => ({ counts: { ...s.counts, [businessId]: count } })),
}));

interface Draft {
	/** Cambia con cada edición: un reintento del mismo envío no duplica la comanda. */
	request: string;
	lines: Line[];
}

/** Lo anotado y aún sin mandar a cocina, por cuenta. Sobrevive a cerrar la app. */
export const useDrafts = create<{ byAccount: Record<string, Draft>; setLines: (accountId: string, lines: Line[]) => void }>()(
	persist(
		(set) => ({
			byAccount: {},
			setLines: (accountId, lines) =>
				set((s) => {
					const { [accountId]: _previous, ...rest } = s.byAccount;
					return { byAccount: lines.length ? { ...rest, [accountId]: { request: requestId(), lines } } : rest };
				}),
		}),
		{ name: "coco-table-drafts", storage: createJSONStorage(() => AsyncStorage) },
	),
);

const NO_LINES: Line[] = [];
export const useDraftLines = (accountId: string) => useDrafts((s) => s.byAccount[accountId]?.lines ?? NO_LINES);

/** ¿Se muestra la pestaña «Mesas»? Con la comanda encendida: a quien atiende, y al dueño cuando ya puso mesas. */
export const useTablesTab = () => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const onlyServices = useAppStore((s) => !!s.activeBusiness && !s.activeBusiness.fulfillmentModes.some((m) => m !== "service"));
	const serves = usePermission("tables_serve");
	const owner = useIsOwner();
	const on = usePlatformSettings("kitchen_")?.kitchen_enabled === 1;
	const count = useTableCount((s) => (businessId ? s.counts[businessId] : 0));
	const enabled = on && serves && !!businessId && !onlyServices;
	useEffect(() => {
		if (!enabled || !owner) return;
		call<Floor>(supabase, "tables_floor", { p_business: businessId })
			.then((floor) => useTableCount.getState().set(businessId, floor.count))
			.catch(() => {});
	}, [supabase, businessId, enabled, owner]);
	return enabled && (!owner || (count ?? 0) > 0);
};

/** Mesero sin más permisos: solo ve Mesas y Perfil. */
export const useOnlyTables = () => {
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const owner = useIsOwner();
	const permissions = useStaffAccessStore((s) => s.memberships.find((m) => m.businessId === businessId && m.status === "active")?.permissions);
	const granted = Object.entries(permissions ?? {}).filter(([, value]) => value);
	return !owner && granted.length > 0 && granted.every(([key]) => key.startsWith("tables_"));
};

/** El salón del negocio activo, consultado cada pocos segundos mientras se ve. */
export const useFloor = (active: boolean) => {
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const live = useLive(businessId ? () => call<Floor>(supabase, "tables_floor", { p_business: businessId }) : null, 5000, active);
	// Al cambiar de negocio no se muestran las mesas del anterior.
	useEffect(() => {
		if (active) void live.reload();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [businessId]);
	return live;
};

export const useAccount = (accountId: string, active: boolean) => {
	const supabase = useSupabaseContext();
	const live = useLive(() => call<Account>(supabase, "table_account", { p_account: accountId }), 5000, active);
	useEffect(() => {
		if (active) void live.reload();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [accountId]);
	// La respuesta de otra cuenta (se cambió de mesa en el panel) no se muestra.
	return { ...live, data: live.data?.id === accountId ? live.data : null };
};
