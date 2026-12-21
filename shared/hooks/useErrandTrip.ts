import { useCallback, useEffect, useState } from "react";
import type { GeoLocation } from "../core/entities";
import { useSupabaseContext } from "../providers/SupabaseContext";

export interface ErrandStop {
	position: number;
	place: "client" | "place";
	done: boolean;
	/** El repartidor no ve direcciones antes de aceptar. */
	address: string | null;
	/** Punto en el mapa (si se marcó); tampoco lo ve el repartidor antes de aceptar. */
	location: GeoLocation | null;
}

export interface ErrandTrip {
	started_at: string | null;
	min_fee: number;
	max_minutes: number;
	deadline: string | null;
	cancel_requested_at: string | null;
	reported: boolean;
	stops: ErrandStop[];
}

/** Recorrido y candado de un mandado; se refresca solo mientras está activo. */
export const useErrandTrip = (orderId: string, status: string, enabled: boolean) => {
	const supabase = useSupabaseContext();
	const [trip, setTrip] = useState<ErrandTrip | null>(null);

	const reload = useCallback(async () => {
		const { data, error } = await supabase.rpc("errand_trip", { p_order: orderId });
		if (!error && data) setTrip(data as unknown as ErrandTrip);
	}, [supabase, orderId]);

	useEffect(() => {
		if (!enabled) return;
		reload();
		if (status !== "assigned" && status !== "in_transit") return;
		const timer = setInterval(reload, 10_000);
		return () => clearInterval(timer);
	}, [reload, status, enabled]);

	return { trip, reload };
};
