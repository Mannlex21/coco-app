import { catalogSearchIds } from "./catalogSearch";
import { useCallback, useEffect, useState } from "react";
import { TABLES } from "@coco/shared/constants";
import type { Modifier } from "@coco/shared/core/entities/Modifier";
import { StorageRepository } from "../../infrastructure/supabase/StorageRepository";
import { GENERIC_UPLOAD_ERROR, ImageUploadError } from "../../infrastructure/supabase/imageRules";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

/** Modificador del catálogo del negocio, con los grupos donde está. */
export interface CatalogModifier extends Modifier {
	groups: { id: string; name: string }[];
}

export interface ModifierInput {
	name: string;
	extraPrice: number;
	isAvailable: boolean;
	/** Foto opcional: URL guardada o archivo local a subir. */
	imageUrl?: string;
}

/** Catálogo de modificadores del negocio (cada uno puede estar en varios grupos o en ninguno). */
export const useModifiers = () => {
	const supabase = useSupabaseContext();
	const activeBusiness = useAppStore((s) => s.activeBusiness);
	const [modifiers, setModifiers] = useState<CatalogModifier[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [searchTerm, setSearchTerm] = useState("");

	const fetchModifiers = useCallback(
		async (search: string = "") => {
			if (!activeBusiness?.id) return;
			setLoading(true);
			setError(null);
			try {
				let query = supabase
					.from(TABLES.MODIFIER_OPTIONS)
					.select(
						"id, name, extra_price, is_available, image_url, modifier_group_options(modifier_groups(id, name, internal_name))",
					)
					.eq("business_id", activeBusiness.id)
					.order("name", { ascending: true });
				if (search.trim() !== "") query = query.in("id", await catalogSearchIds(supabase, activeBusiness.id, "modifier_options", search));

				const { data, error: err } = await query;
				if (err) throw err;

				setModifiers(
					(data ?? []).map((row: any) => ({
						id: row.id,
						name: row.name,
						extraPrice: row.extra_price ?? undefined,
						isAvailable: row.is_available,
						imageUrl: row.image_url ?? undefined,
						groups: (row.modifier_group_options ?? [])
							.map((l: any) => l.modifier_groups)
							.filter(Boolean)
							.map((g: any) => ({ id: g.id, name: g.internal_name || g.name })),
					})),
				);
			} catch (e: any) {
				console.error("Error fetching modifiers:", e);
				setError(friendlyMessage(e.message) || "No se pudieron cargar los modificadores");
			} finally {
				setLoading(false);
			}
		},
		[supabase, activeBusiness?.id],
	);

	useEffect(() => {
		fetchModifiers(searchTerm);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [fetchModifiers]);

	/** Crea (sin id) o actualiza un modificador. Devuelve el modificador guardado. */
	const saveModifier = async (input: ModifierInput, id?: string): Promise<Modifier> => {
		if (!activeBusiness?.id) throw new Error("No hay un negocio activo");
		let imageUrl = input.imageUrl;
		if (imageUrl?.startsWith("file://")) {
			const result = await new StorageRepository(supabase).uploadImage(
				imageUrl,
				"merchants",
				activeBusiness.id,
				["modifiers"],
				`modifier-${Date.now()}`,
			);
			if (result.error || !result.url) throw new ImageUploadError(result.error ?? GENERIC_UPLOAD_ERROR);
			imageUrl = result.url;
		}
		const payload = {
			image_url: imageUrl ?? null,
			name: input.name.trim(),
			extra_price: input.extraPrice || 0,
			is_available: input.isAvailable,
		};
		if (id) {
			const { error: err } = await supabase.from(TABLES.MODIFIER_OPTIONS).update(payload).eq("id", id);
			if (err) throw err;
			await fetchModifiers(searchTerm);
			return { id, name: payload.name, extraPrice: payload.extra_price, isAvailable: payload.is_available, imageUrl };
		}
		const { data, error: err } = await supabase
			.from(TABLES.MODIFIER_OPTIONS)
			.insert({ ...payload, business_id: activeBusiness.id })
			.select("id")
			.single();
		if (err) throw err;
		await fetchModifiers(searchTerm);
		return { id: data.id, name: payload.name, extraPrice: payload.extra_price, isAvailable: payload.is_available, imageUrl };
	};

	/** Borra el modificador del catálogo (sale de todos sus grupos). */
	const deleteModifier = async (id: string) => {
		const { error: err } = await supabase.from(TABLES.MODIFIER_OPTIONS).delete().eq("id", id);
		if (err) throw err;
		setModifiers((prev) => prev.filter((m) => m.id !== id));
	};

	const toggleModifier = async (id: string, isAvailable: boolean) => {
		const { error: err } = await supabase.from(TABLES.MODIFIER_OPTIONS).update({ is_available: isAvailable }).eq("id", id);
		if (err) throw err;
		setModifiers((prev) => prev.map((m) => (m.id === id ? { ...m, isAvailable } : m)));
	};

	return {
		modifiers,
		loading,
		error,
		searchTerm,
		setSearchTerm,
		refetch: fetchModifiers,
		saveModifier,
		deleteModifier,
		toggleModifier,
	};
};
