import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useDialog } from "@coco/shared/providers";

interface FavoritesState {
	ids: string[];
	setIds: (ids: string[]) => void;
}

export const useFavoritesStore = create<FavoritesState>((set) => ({
	ids: [],
	setIds: (ids) => set({ ids }),
}));

/** Carga los "Me gusta" de la cuenta (tabla business_favorites). Montar una vez en el navegador. */
export const useFavoritesSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const setIds = useFavoritesStore((s) => s.setIds);

	useEffect(() => {
		if (!userId) return setIds([]);
		let cancelled = false;
		supabase
			.from("business_favorites")
			.select("business_id")
			.eq("user_id", userId)
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) return console.error("Error cargando Me gusta:", error);
				setIds((data ?? []).map((r) => r.business_id));
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, userId, setIds]);
};

/** "Me gusta" de un negocio: cambia al instante y se revierte si la base lo rechaza. */
export const useFavorite = (businessId: string) => {
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const userId = useAppStore((s) => s.user?.id);
	const liked = useFavoritesStore((s) => s.ids.includes(businessId));

	const toggle = useCallback(async () => {
		if (!userId) return;
		const { ids, setIds } = useFavoritesStore.getState();
		const wasLiked = ids.includes(businessId);
		setIds(wasLiked ? ids.filter((id) => id !== businessId) : [...ids, businessId]);

		const { error } = wasLiked
			? await supabase.from("business_favorites").delete().eq("user_id", userId).eq("business_id", businessId)
			: await supabase.from("business_favorites").insert({ user_id: userId, business_id: businessId });
		if (error) {
			console.error("Error guardando Me gusta:", error);
			useFavoritesStore.getState().setIds(ids);
			showDialog({ title: "No se pudo guardar", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
		}
	}, [supabase, userId, businessId, showDialog]);

	return { liked, toggle };
};
