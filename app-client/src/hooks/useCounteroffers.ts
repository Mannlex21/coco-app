import { useCallback, useEffect, useState } from "react";
import { Notifications } from "@coco/shared/native/notifications";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

export interface Counteroffer {
	id: string;
	amount: number;
	expiresAt: Date;
}

/**
 * Contraofertas pendientes de tarifa que los repartidores hacen a un mandado, con Realtime.
 * Solo se consulta mientras el mandado sigue buscando repartidor (`enabled`).
 */
export const useCounteroffers = (orderId: string, enabled: boolean) => {
	const supabase = useSupabaseContext();
	const [offers, setOffers] = useState<Counteroffer[]>([]);

	const load = useCallback(async () => {
		const { data, error } = await supabase
			.from("order_counteroffers")
			.select("id, amount, expires_at")
			.eq("order_id", orderId)
			.eq("status", "pending")
			.gt("expires_at", new Date().toISOString())
			.order("created_at");
		if (error) return console.error("Error cargando contraofertas:", error);
		setOffers((data ?? []).map((o) => ({ id: o.id, amount: Number(o.amount), expiresAt: new Date(o.expires_at) })));
	}, [supabase, orderId]);

	useEffect(() => {
		if (!enabled) return setOffers([]);
		load();
		const channel = supabase
			.channel(`counteroffers:${orderId}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: "order_counteroffers", filter: `order_id=eq.${orderId}` },
				() => load(),
			)
			.subscribe();
		// Respaldo: en teléfono el aviso llegaba sin que Realtime refrescara la lista.
		const push = Notifications.addNotificationReceivedListener(() => load());
		const poll = setInterval(load, 8_000);
		return () => {
			push.remove();
			clearInterval(poll);
			supabase.removeChannel(channel);
		};
	}, [supabase, orderId, enabled, load]);

	return { offers, reload: load };
};
