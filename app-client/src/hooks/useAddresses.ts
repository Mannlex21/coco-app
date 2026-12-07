import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

export interface SavedAddress {
	id: string;
	name: string;
	address: string;
}

interface AddressState {
	addresses: SavedAddress[];
	/** Dirección elegida para entregas; se recuerda en el teléfono. */
	selectedId: string | null;
	loaded: boolean;
	set: (addresses: SavedAddress[]) => void;
	select: (id: string | null) => void;
	reset: () => void;
}

export const useAddressStore = create<AddressState>()(
	persist(
		(set) => ({
			addresses: [],
			selectedId: null,
			loaded: false,
			set: (addresses) => set({ addresses, loaded: true }),
			select: (selectedId) => set({ selectedId }),
			reset: () => set({ addresses: [], loaded: false }),
		}),
		{
			name: "coco-client-address",
			storage: createJSONStorage(() => AsyncStorage),
			partialize: (s) => ({ selectedId: s.selectedId }),
		},
	),
);

/** La dirección elegida; si no hay elegida o ya no existe, la predeterminada o la primera. */
export const selectCurrentAddress = (s: Pick<AddressState, "addresses" | "selectedId">) =>
	s.addresses.find((a) => a.id === s.selectedId) ?? s.addresses[0] ?? null;

/** Carga las direcciones de la cuenta (tabla user_addresses). Montar una vez en el navegador. */
export const useAddressesSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);

	useEffect(() => {
		if (!userId) return useAddressStore.getState().reset();
		let cancelled = false;
		supabase
			.from("user_addresses")
			.select("id, name, address, is_default, created_at")
			.eq("user_id", userId)
			.order("created_at")
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) return console.error("Error cargando direcciones:", error);
				useAddressStore.getState().set((data ?? []).map((a) => ({ id: a.id, name: a.name, address: a.address })));
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, userId]);
};

export const useAddresses = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const addresses = useAddressStore((s) => s.addresses);
	const loaded = useAddressStore((s) => s.loaded);
	const current = useAddressStore(selectCurrentAddress);
	const select = useAddressStore((s) => s.select);

	// Sin GPS aún: la ubicación queda en (0,0) y el repartidor se guía por el texto (igual que el resto de la app).
	const add = useCallback(
		async (name: string, address: string) => {
			if (!userId) throw new Error("Sesión no válida");
			const { data, error } = await supabase
				.from("user_addresses")
				.insert({
					user_id: userId,
					name: name.trim(),
					address: address.trim(),
					location: { lat: 0, lng: 0 },
					is_default: useAddressStore.getState().addresses.length === 0,
				})
				.select("id, name, address")
				.single();
			if (error) throw error;
			const store = useAddressStore.getState();
			store.set([...store.addresses, data]);
			store.select(data.id);
		},
		[supabase, userId],
	);

	const remove = useCallback(
		async (id: string) => {
			const { error } = await supabase.from("user_addresses").delete().eq("id", id);
			if (error) throw error;
			const store = useAddressStore.getState();
			store.set(store.addresses.filter((a) => a.id !== id));
		},
		[supabase],
	);

	return { addresses, loaded, current, select, add, remove };
};
