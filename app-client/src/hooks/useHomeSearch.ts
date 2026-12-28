import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import type { Business } from "@coco/shared/core/entities";

const KEY = "coco:recent-searches";
const MAX_RECENT = 8;

interface HomeSearch {
	/** Búsqueda ya enviada: la que filtra Inicio. Lo que se está escribiendo vive en el panel. */
	search: string;
	category: string | null;
	recent: string[];
	/** Los negocios que ya cargó Inicio, para sugerirlos sin volver a pedirlos. */
	directory: Business[];
	/** Dirección con la que se pidieron. */
	directoryScope?: string | null;
	setSearch: (search: string) => void;
	setCategory: (category: string | null) => void;
	addRecent: (term: string) => void;
	clearRecent: () => void;
}

export const useHomeSearch = create<HomeSearch>((set, get) => ({
	search: "",
	category: null,
	recent: [],
	directory: [],
	directoryScope: undefined,
	setSearch: (search) => set({ search }),
	setCategory: (category) => set({ category }),
	addRecent: (term) => {
		const recent = [term, ...get().recent.filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, MAX_RECENT);
		set({ recent });
		void AsyncStorage.setItem(KEY, JSON.stringify(recent)).catch(() => {});
	},
	clearRecent: () => {
		set({ recent: [] });
		void AsyncStorage.removeItem(KEY).catch(() => {});
	},
}));

// Al cerrar sesión, lo buscado no queda para quien entre después.
useAppStore.subscribe((s, prev) => {
	if (prev.user && !s.user) {
		useHomeSearch.getState().clearRecent();
		useHomeSearch.setState({ directory: [], directoryScope: undefined });
	}
});

void AsyncStorage.getItem(KEY)
	.then((v) => v && useHomeSearch.setState({ recent: JSON.parse(v) }))
	.catch(() => {});
