import { useEffect } from "react";
import { create } from "zustand";
import { useSupabaseContext } from "../providers/SupabaseContext";

export interface ErrandTypeInfo {
	id: string;
	label: string;
	description: string;
	icon: string;
	/** to_me: lugar → cliente · from_me: cliente → lugar · round_trip: ida y vuelta · multi: varios lugares. */
	route: "to_me" | "from_me" | "round_trip" | "multi";
	allowsWait: boolean;
	maxStops: number;
	minFee: number;
	extraStopFee: number;
	active: boolean;
}

const useStore = create<{ types: ErrandTypeInfo[] | null }>(() => ({ types: null }));

/** Catálogo de tipos de mandado que fija el administrador (incluye inactivos, para nombrar mandados viejos). */
export const useErrandTypes = () => {
	const supabase = useSupabaseContext();
	const types = useStore((s) => s.types);

	useEffect(() => {
		supabase
			.from("errand_types")
			.select("*")
			.order("position")
			.then(({ data, error }) => {
				if (error) return console.error("Error cargando tipos de mandado:", error.message);
				useStore.setState({
					types: data.map((t) => ({
						id: t.id,
						label: t.label,
						description: t.description,
						icon: t.icon,
						route: t.route as ErrandTypeInfo["route"],
						allowsWait: t.allows_wait,
						maxStops: t.max_stops,
						minFee: Number(t.min_fee),
						extraStopFee: Number(t.extra_stop_fee),
						active: t.active,
					})),
				});
			});
	}, [supabase]);

	const label = (id: string | undefined) => types?.find((t) => t.id === id)?.label ?? "Mandado";
	return { types, label };
};
