import { useEffect, useMemo, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import {
	BUSINESS_CATEGORY_GROUPS,
	BUSINESS_CATEGORY_LABELS,
	DEFAULT_FULFILLMENT_BY_CATEGORY,
	DEFAULT_SERVICE_PLACES_BY_CATEGORY,
	VEHICLE_DESCRIPTIONS,
	VEHICLE_LABELS,
} from "@coco/shared/constants";
import type { FulfillmentMode, ServicePlace } from "@coco/shared/core/entities";

export interface CategoryOption {
	id: string;
	label: string;
	groupId: string;
	active: boolean;
	defaultModes: FulfillmentMode[];
	defaultPlaces: ServicePlace[];
}

export interface CategoryGroup {
	id: string;
	title: string;
	categories: CategoryOption[];
}

export interface VehicleTypeOption {
	id: string;
	label: string;
	description: string;
	icon: string;
	rank: number;
	requiresPlate: boolean;
	allowsFreight: boolean;
	active: boolean;
}

interface Catalogs {
	groups: (Omit<CategoryGroup, "categories"> & { active: boolean; position: number })[];
	categories: (CategoryOption & { position: number })[];
	vehicleTypes: VehicleTypeOption[];
}

// Lo que se usa mientras llegan los catálogos de la base (o si no hay red): los valores de fábrica.
const FALLBACK: Catalogs = {
	groups: BUSINESS_CATEGORY_GROUPS.map((g, i) => ({ id: g.title, title: g.title, active: true, position: i })),
	categories: ([] as Catalogs["categories"]).concat(
		...BUSINESS_CATEGORY_GROUPS.map((g) =>
			g.categories.map((id, i) => ({
			id,
			label: BUSINESS_CATEGORY_LABELS[id],
			groupId: g.title,
			active: true,
			position: i,
			defaultModes: DEFAULT_FULFILLMENT_BY_CATEGORY[id] ?? ["delivery"],
			defaultPlaces: DEFAULT_SERVICE_PLACES_BY_CATEGORY[id] ?? ["at_business"],
			})),
		),
	),
	vehicleTypes: Object.keys(VEHICLE_LABELS).map((id, i) => ({
		id,
		label: VEHICLE_LABELS[id as keyof typeof VEHICLE_LABELS],
		description: VEHICLE_DESCRIPTIONS[id as keyof typeof VEHICLE_DESCRIPTIONS],
		icon: "car-outline",
		rank: i + 1,
		requiresPlate: id !== "bicycle",
		allowsFreight: ["pickup", "van", "truck"].includes(id),
		active: true,
	})),
};

const CACHE_MS = 5 * 60 * 1000;
let cache: { data: Catalogs; at: number } | null = null;

/**
 * Giros de negocio (agrupados) y tipos de vehículo que administra el administrador en la base.
 * Las listas ofrecen solo lo activo; las etiquetas resuelven también lo ya oculto.
 * `categoryGroups(currentId)` conserva el giro actual de un negocio aunque ya no se ofrezca.
 */
export const useCatalogs = () => {
	const supabase = useSupabaseContext();
	const [data, setData] = useState<Catalogs>(cache?.data ?? FALLBACK);

	useEffect(() => {
		if (cache && Date.now() - cache.at < CACHE_MS) return;
		let cancelled = false;
		(async () => {
			const [g, c, v] = await Promise.all([
				supabase.from("business_category_groups").select("id, title, position, active"),
				supabase
					.from("business_categories")
					.select("id, label, group_id, position, active, default_fulfillment_modes, default_service_places"),
				supabase
					.from("vehicle_types")
					.select("id, label, description, icon, rank, requires_plate, allows_freight, active"),
			]);
			if (g.error || c.error || v.error || !g.data || !c.data || !v.data) {
				return console.error("Error cargando catálogos:", g.error ?? c.error ?? v.error);
			}
			const loaded: Catalogs = {
				groups: g.data.map((r) => ({ id: r.id, title: r.title, active: r.active, position: r.position })),
				categories: c.data.map((r) => ({
					id: r.id,
					label: r.label,
					groupId: r.group_id,
					active: r.active,
					position: r.position,
					defaultModes: r.default_fulfillment_modes as FulfillmentMode[],
					defaultPlaces: r.default_service_places as ServicePlace[],
				})),
				vehicleTypes: v.data
					.map((r) => ({
						id: r.id,
						label: r.label,
						description: r.description,
						icon: r.icon,
						rank: r.rank,
						requiresPlate: r.requires_plate,
						allowsFreight: r.allows_freight,
						active: r.active,
					}))
					.sort((a, b) => a.rank - b.rank),
			};
			cache = { data: loaded, at: Date.now() };
			if (!cancelled) setData(loaded);
		})();
		return () => {
			cancelled = true;
		};
	}, [supabase]);

	return useMemo(() => {
		const categoryGroups = (currentId?: string): CategoryGroup[] =>
			[...data.groups]
				.sort((a, b) => a.position - b.position)
				.map((group) => ({
					id: group.id,
					title: group.title,
					active: group.active,
					categories: data.categories
						.filter((c) => c.groupId === group.id && (c.active || c.id === currentId))
						.sort((a, b) => a.position - b.position),
				}))
				.filter((group) => group.categories.length > 0 && (group.active || group.categories.some((c) => c.id === currentId)))
				.map(({ id, title, categories }) => ({ id, title, categories }));
		const category = (id: string) => data.categories.find((c) => c.id === id);
		const vehicle = (id: string) => data.vehicleTypes.find((v) => v.id === id);
		return {
			categoryGroups,
			category,
			categoryLabel: (id: string) => category(id)?.label ?? id,
			/** Tipos de vehículo que se ofrecen al registrar uno (activos, de menor a mayor capacidad). */
			vehicleTypes: data.vehicleTypes.filter((v) => v.active),
			vehicle,
			vehicleLabel: (id: string) => vehicle(id)?.label ?? id,
		};
	}, [data]);
};
