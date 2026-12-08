import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useDialog } from "@coco/shared/providers";
import { AddressParts, formatAddress, parseAddressParts } from "@coco/shared/utils/address";

export interface SavedAddress {
	id: string;
	name: string;
	/** Texto de una línea (columna address): lo que ven pedidos y repartidores. */
	address: string;
	/** Desglose para editar; vacío en direcciones guardadas antes de existir el formulario por campos. */
	parts: AddressParts;
}

const COLUMNS = "id, name, address, address_parts";
const toSaved = (a: { id: string; name: string; address: string; address_parts: unknown }): SavedAddress => ({
	id: a.id,
	name: a.name,
	address: a.address,
	parts: parseAddressParts(a.address_parts),
});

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
			.select(`${COLUMNS}, created_at`)
			.eq("user_id", userId)
			.order("created_at")
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) return console.error("Error cargando direcciones:", error);
				useAddressStore.getState().set((data ?? []).map(toSaved));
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
	const { showDialog } = useDialog();

	// Sin GPS aún: la ubicación queda en (0,0) y el repartidor se guía por el texto (igual que el resto de la app).
	const add = useCallback(
		async (name: string, parts: AddressParts) => {
			if (!userId) throw new Error("Sesión no válida");
			const { data, error } = await supabase
				.from("user_addresses")
				.insert({
					user_id: userId,
					name: name.trim(),
					address: formatAddress(parts),
					address_parts: parts,
					location: { lat: 0, lng: 0 },
					is_default: useAddressStore.getState().addresses.length === 0,
				})
				.select(COLUMNS)
				.single();
			if (error) throw error;
			const saved = toSaved(data);
			const store = useAddressStore.getState();
			store.set([...store.addresses, saved]);
			store.select(saved.id);
		},
		[supabase, userId],
	);

	const update = useCallback(
		async (id: string, name: string, parts: AddressParts) => {
			const { data, error } = await supabase
				.from("user_addresses")
				.update({ name: name.trim(), address: formatAddress(parts), address_parts: parts })
				.eq("id", id)
				.select(COLUMNS)
				.single();
			if (error) throw error;
			const saved = toSaved(data);
			const store = useAddressStore.getState();
			store.set(store.addresses.map((a) => (a.id === id ? saved : a)));
		},
		[supabase],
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

	/** Pide confirmación y elimina; los dos lugares que listan direcciones usan este mismo flujo. */
	const confirmRemove = useCallback(
		(address: SavedAddress) =>
			showDialog({
				title: "Eliminar dirección",
				message: `¿Quitar "${address.name}" de tus direcciones?`,
				type: "options",
				intent: "error",
				confirmText: "Eliminar",
				onConfirm: () =>
					remove(address.id).catch((err) =>
						showDialog({
							title: "No se pudo eliminar",
							message: err?.message ?? "Inténtalo de nuevo.",
							intent: "error",
						}),
					),
			}),
		[remove, showDialog],
	);

	return { addresses, loaded, current, select, add, update, confirmRemove };
};
