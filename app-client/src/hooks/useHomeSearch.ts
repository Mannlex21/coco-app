import { create } from "zustand";

/** Texto del buscador de Inicio: en pantalla ancha se escribe en la barra de arriba. */
export const useHomeSearch = create<{ search: string; setSearch: (search: string) => void }>((set) => ({
	search: "",
	setSearch: (search) => set({ search }),
}));
