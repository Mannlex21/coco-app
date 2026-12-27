import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { onRejoin } from "@coco/shared/utils/onRejoin";

export interface InboxItem {
	id: string;
	type: string | null;
	title: string;
	body: string;
	data: Record<string, unknown>;
	read: boolean;
	createdAt: Date;
}

interface InboxState {
	items: InboxItem[];
	loaded: boolean;
	set: (items: InboxItem[]) => void;
}

const useInboxStore = create<InboxState>((set) => ({
	items: [],
	loaded: false,
	set: (items) => set({ items, loaded: true }),
}));

/** Cuántos avisos sin leer hay de un pedido: sirve para marcarlos al abrir su detalle. */
const unreadOfOrder = (orderId: string) => (s: InboxState) =>
	s.items.filter((i) => !i.read && i.data?.orderId === orderId).length;

/**
 * Al ver un pedido (desde la bandeja, un aviso push o la lista) sus avisos quedan leídos: así la
 * campana no sigue contando avisos que la persona ya vio. También cubre los que llegan con el detalle abierto.
 */
export const useMarkOrderNotificationsRead = (orderId: string | undefined) => {
	const supabase = useSupabaseContext();
	const pending = useInboxStore((s) => (orderId ? s.items.filter((i) => !i.read && i.data?.orderId === orderId).length : 0));

	useEffect(() => {
		if (!orderId || pending === 0) return;
		const state = useInboxStore.getState();
		const ids = state.items.filter((i) => !i.read && i.data?.orderId === orderId).map((i) => i.id);
		if (ids.length === 0) return;
		state.set(state.items.map((i) => (ids.includes(i.id) ? { ...i, read: true } : i)));
		supabase
			.from("user_notifications")
			.update({ read_at: new Date().toISOString() })
			.in("id", ids)
			.then(({ error }) => {
				if (error) console.error("Error marcando notificaciones del pedido:", error);
			});
	}, [supabase, orderId, pending]);
};

export const useUnreadCount = () => useInboxStore((s) => s.items.filter((i) => !i.read).length);

/** Mantiene la bandeja (tabla user_notifications) al día con Realtime. Montar una vez en el navegador. */
export const useInboxSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const appRole = useAppStore((s) => s.appRole);

	useEffect(() => {
		if (!userId) return useInboxStore.setState({ items: [], loaded: false });
		const load = async () => {
			let query = supabase.from("user_notifications").select("id, type, title, body, data, read_at, created_at");
			// Solo los avisos de esta app (sin app = de la cuenta, se ven en todas).
			if (appRole) query = query.or(`app.is.null,app.eq.${appRole}`);
			const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
			if (error) return console.error("Error cargando notificaciones:", error);
			useInboxStore.getState().set(
				data.map((n) => ({
					id: n.id,
					type: n.type,
					title: n.title,
					body: n.body,
					data: (n.data ?? {}) as Record<string, unknown>,
					read: !!n.read_at,
					createdAt: new Date(n.created_at),
				})),
			);
		};
		load();
		const channel = supabase
			.channel(`inbox:${userId}`)
			.on("postgres_changes", { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${userId}` }, load)
			.subscribe(onRejoin(load));
		return () => {
			supabase.removeChannel(channel);
		};
	}, [supabase, userId, appRole]);
};

export const useInbox = () => {
	const supabase = useSupabaseContext();
	const items = useInboxStore((s) => s.items);
	const loaded = useInboxStore((s) => s.loaded);

	const patch = (fn: (items: InboxItem[]) => InboxItem[]) => useInboxStore.getState().set(fn(useInboxStore.getState().items));

	const markRead = useCallback(
		async (id: string) => {
			patch((all) => all.map((i) => (i.id === id ? { ...i, read: true } : i)));
			const { error } = await supabase.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
			if (error) console.error("Error marcando notificación:", error);
		},
		[supabase],
	);

	const markAllRead = useCallback(async () => {
		patch((all) => all.map((i) => ({ ...i, read: true })));
		const { error } = await supabase.from("user_notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
		if (error) console.error("Error marcando notificaciones:", error);
	}, [supabase]);

	const clear = useCallback(async () => {
		const ids = useInboxStore.getState().items.map((i) => i.id);
		patch(() => []);
		const { error } = await supabase.from("user_notifications").delete().in("id", ids);
		if (error) console.error("Error borrando notificaciones:", error);
	}, [supabase]);

	return { items, loaded, markRead, markAllRead, clear };
};
