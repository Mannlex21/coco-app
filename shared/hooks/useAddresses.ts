import { useCallback, useEffect } from "react";
import { AppState } from "react-native";
import { create } from "zustand";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useDialog } from "@coco/shared/providers";
import { AddressParts, formatAddress, parseAddressParts } from "@coco/shared/utils/address";

/**
 * Libreta de direcciones de la cuenta (tabla user_addresses), la misma en cliente, repartidor y negocio.
 * La predeterminada define la zona (municipio o localidad foránea) de la cuenta (alcance): la base solo cambia la predeterminada con
 * set_default_address y no deja borrar la predeterminada ni la única.
 */
export interface SavedAddress {
	id: string;
	name: string;
	/** Texto de una línea (columna address): lo que ven pedidos y repartidores. */
	address: string;
	parts: AddressParts;
	isDefault: boolean;
	/** Clave de zona del catálogo ("Estado|Municipio" o "Estado|Municipio|Localidad", la calcula la base); null si la dirección no tiene municipio válido. */
	municipalityKey: string | null;
	/** Ubicación guardada con el botón de ubicación; null si la dirección se escribió a mano ((0,0) en la base). */
	location: { lat: number; lng: number } | null;
}

const COLUMNS = "id, name, address, address_parts, is_default, municipality_key, location";
type Row = {
	id: string;
	name: string;
	address: string;
	address_parts: unknown;
	is_default: boolean;
	municipality_key: string | null;
	location: unknown;
};
/** Ubicación guardada o null si falta o es (0,0), el valor "vacío". */
const parseLocation = (raw: unknown): { lat: number; lng: number } | null => {
	const { lat, lng } = (raw ?? {}) as { lat?: unknown; lng?: unknown };
	return typeof lat === "number" && typeof lng === "number" && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
};

const toSaved = (a: Row): SavedAddress => ({
	id: a.id,
	name: a.name,
	address: a.address,
	parts: parseAddressParts(a.address_parts),
	isDefault: a.is_default,
	municipalityKey: a.municipality_key,
	location: parseLocation(a.location),
});

interface AddressState {
	addresses: SavedAddress[];
	loaded: boolean;
	/** La carga falló (sin red): no se bloquea la app por no saber si hay dirección. */
	failed: boolean;
	set: (addresses: SavedAddress[]) => void;
	fail: () => void;
	reset: () => void;
}

export const useAddressStore = create<AddressState>()((set) => ({
	addresses: [],
	loaded: false,
	failed: false,
	set: (addresses) => set({ addresses, loaded: true, failed: false }),
	fail: () => set({ failed: true }),
	reset: () => set({ addresses: [], loaded: false, failed: false }),
}));

/** La dirección predeterminada (la que se usa para entregas y define el municipio de la cuenta). */
export const selectCurrentAddress = (s: Pick<AddressState, "addresses">) =>
	s.addresses.find((a) => a.isDefault) ?? s.addresses[0] ?? null;

/** Zona de la cuenta (clave de zona): la de su dirección predeterminada. */
export const selectScopeKey = (s: Pick<AddressState, "addresses">) => selectCurrentAddress(s)?.municipalityKey ?? null;

const fetchAddresses = async (supabase: ReturnType<typeof useSupabaseContext>, userId: string) => {
	const { data, error } = await supabase
		.from("user_addresses")
		.select(`${COLUMNS}, created_at`)
		.eq("user_id", userId)
		.order("created_at");
	if (error) throw error;
	return (data ?? []).map(toSaved);
};

const RETRY_MAX_MS = 30_000;

/**
 * Carga las direcciones de la cuenta. Montar una vez, tras iniciar sesión (lo hace useAddressGate).
 * Si la carga falla reintenta sola (2 s, 4 s… hasta 30 s, y al volver la app al frente) hasta lograrlo: un fallo
 * pasajero justo tras el registro dejaba la puerta de la dirección obligatoria abierta para siempre (L-61).
 */
export const useAddressesSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);

	useEffect(() => {
		useAddressStore.getState().reset();
		if (!userId) return;
		let cancelled = false;
		let inFlight = false;
		let attempt = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const load = () => {
			if (cancelled || inFlight) return;
			clearTimeout(timer);
			inFlight = true;
			fetchAddresses(supabase, userId)
				.then((list) => {
					if (!cancelled) useAddressStore.getState().set(list);
				})
				.catch((error) => {
					if (cancelled) return;
					console.error("Error cargando direcciones:", error);
					useAddressStore.getState().fail();
					timer = setTimeout(load, Math.min(2000 * 2 ** attempt++, RETRY_MAX_MS));
				})
				.finally(() => {
					inFlight = false;
				});
		};
		load();

		const sub = AppState.addEventListener("change", (state) => {
			if (state !== "active" || useAddressStore.getState().loaded) return;
			attempt = 0;
			load();
		});
		return () => {
			cancelled = true;
			clearTimeout(timer);
			sub.remove();
		};
	}, [supabase, userId]);
};

/**
 * Dirección obligatoria (un solo mecanismo para cliente, repartidor y dueño de negocio, con cualquier forma de
 * iniciar sesión): sincroniza la libreta y dice si falta una dirección con estado y municipio.
 * - `pending`: aún no se sabe (primera carga en curso). La app espera en vez de abrir Inicio.
 * - `missing`: cargada y sin dirección con municipio → «Registra tu dirección».
 * Sin red (la carga falló) no bloquea y sigue reintentando; al lograrlo aplica la puerta. La base aplica la regla de
 * todos modos. El admin está exento (ve todo).
 */
export const useAddressGate = (enabled = true) => {
	useAddressesSync();
	const isAdmin = useAppStore((s) => s.user?.role === "admin");
	const missing = useAddressStore(
		(s) => s.loaded && !s.addresses.some((a) => a.municipalityKey),
	);
	const pending = useAddressStore((s) => !s.loaded && !s.failed);
	const active = enabled && !isAdmin;
	return { missing: active && missing, pending: active && pending };
};

export const useAddresses = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const addresses = useAddressStore((s) => s.addresses);
	const loaded = useAddressStore((s) => s.loaded);
	const current = useAddressStore(selectCurrentAddress);
	const { showDialog } = useDialog();

	const reload = useCallback(async () => {
		if (!userId) return;
		useAddressStore.getState().set(await fetchAddresses(supabase, userId));
	}, [supabase, userId]);

	// Sin ubicación del teléfono la dirección queda en (0,0) y el repartidor se guía por el texto.
	// La base decide si es la predeterminada (la primera lo es) y calcula su municipio.
	const add = useCallback(
		async (name: string, parts: AddressParts, location?: { lat: number; lng: number }) => {
			if (!userId) throw new Error("Sesión no válida");
			const { error } = await supabase.from("user_addresses").insert({
				user_id: userId,
				name: name.trim(),
				address: formatAddress(parts),
				address_parts: parts,
				location: location ?? { lat: 0, lng: 0 },
			});
			if (error) throw error;
			await reload();
		},
		[supabase, userId, reload],
	);

	const update = useCallback(
		async (id: string, name: string, parts: AddressParts, location?: { lat: number; lng: number }) => {
			const { error } = await supabase
				.from("user_addresses")
				.update({
					name: name.trim(),
					address: formatAddress(parts),
					address_parts: parts,
					...(location ? { location } : {}),
				})
				.eq("id", id);
			if (error) throw error;
			await reload();
		},
		[supabase, reload],
	);

	/** Marca la predeterminada: cambia el municipio de la cuenta (directorio, pedidos y entregas). */
	const select = useCallback(
		async (id: string) => {
			const store = useAddressStore.getState();
			if (store.addresses.find((a) => a.id === id)?.isDefault) return;
			const previous = store.addresses;
			store.set(previous.map((a) => ({ ...a, isDefault: a.id === id })));
			const { error } = await supabase.rpc("set_default_address", { p_id: id });
			if (error) {
				useAddressStore.getState().set(previous);
				showDialog({ title: "No se pudo cambiar", message: error.message || "Inténtalo de nuevo.", intent: "error" });
			}
		},
		[supabase, showDialog],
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

	/** Pide confirmación y elimina. La predeterminada (y por tanto la única) no se puede borrar. */
	const confirmRemove = useCallback(
		(address: SavedAddress) => {
			if (address.isDefault) {
				return showDialog({
					title: "Es tu dirección predeterminada",
					message:
						useAddressStore.getState().addresses.length > 1
							? "Primero marca otra dirección como predeterminada y luego podrás eliminar esta."
							: "Necesitas al menos una dirección. Agrega otra, márcala como predeterminada y luego podrás eliminar esta.",
					intent: "info",
				});
			}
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
			});
		},
		[remove, showDialog],
	);

	return { addresses, loaded, current, select, add, update, confirmRemove };
};
