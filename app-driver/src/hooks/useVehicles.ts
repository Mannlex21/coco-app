import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import type { VehicleType } from "@coco/shared/core/entities";

export interface Vehicle {
	id: string;
	type: VehicleType;
	brand?: string;
	model?: string;
	color?: string;
	plate?: string;
	isActive: boolean;
}

export interface VehicleForm {
	type: VehicleType;
	brand: string;
	model: string;
	color: string;
	plate: string;
}

/** Vehículos del repartidor. Puede tener varios activos; la base garantiza que siempre quede al menos uno. */
export const useVehicles = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const [vehicles, setVehicles] = useState<Vehicle[]>([]);
	const [loaded, setLoaded] = useState(false);

	const load = useCallback(async () => {
		if (!userId) return;
		// La política de lectura también deja ver vehículos de repartidores que entregaron pedidos de esta cuenta
		// (como cliente o dueño): aquí solo van los propios.
		const { data, error } = await supabase
			.from("driver_vehicles")
			.select("id, type, brand, model, color, plate, is_active")
			.eq("driver_id", userId)
			.order("created_at");
		if (error) throw error;
		setVehicles(
			(data ?? []).map((v) => ({
				id: v.id,
				type: v.type as VehicleType,
				brand: v.brand ?? undefined,
				model: v.model ?? undefined,
				color: v.color ?? undefined,
				plate: v.plate ?? undefined,
				isActive: v.is_active,
			})),
		);
		setLoaded(true);
	}, [supabase, userId]);

	useEffect(() => {
		load().catch((err) => console.error("Error cargando vehículos:", err));
	}, [load]);

	const rpc = async (fn: string, args: Record<string, unknown>) => {
		const { error } = await supabase.rpc(fn as any, args as any);
		if (error) throw error;
		await load();
	};

	const save = (id: string | null, form: VehicleForm) =>
		rpc("driver_save_vehicle", {
			// null explícito: JSON descarta `undefined` y la función exige los 7 parámetros.
			p_id: id ?? null,
			p_type: form.type,
			p_brand: form.brand,
			p_model: form.model,
			p_color: form.color,
			p_plate: form.plate,
			p_photo_url: null,
		});
	const setActive = (id: string, active: boolean) =>
		rpc("driver_set_vehicle_active", { p_id: id, p_active: active });
	const remove = (id: string) => rpc("driver_delete_vehicle", { p_id: id });

	return { vehicles, loaded, save, setActive, remove, reload: load };
};
