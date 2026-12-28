import { BUSINESS_COLUMNS } from "@coco/shared/core/businessColumns";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { mapBusiness } from "@coco/shared/core/mappers";
import type { Business } from "@coco/shared/core/entities";
import { selectScopeKey, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useHomeSearch } from "@/hooks/useHomeSearch";

/** El horario abre y cierra negocios cada minuto en la base: la pantalla a la vista se vuelve a consultar sola. */
const REFRESH_MS = 120_000;

/** Repite `refresh` mientras la pantalla está a la vista: cada tanto, al volver a ella y al volver a la app. */
const useAutoRefresh = (refresh: () => unknown) => {
	const focused = useIsFocused();
	// La primera vez ya la carga el propio hook.
	const mounted = useRef(false);
	useEffect(() => {
		const first = !mounted.current;
		mounted.current = true;
		if (!focused) return;
		const run = () => AppState.currentState === "active" && void refresh();
		if (!first) run();
		const timer = setInterval(run, REFRESH_MS);
		const sub = AppState.addEventListener("change", run);
		return () => {
			clearInterval(timer);
			sub.remove();
		};
	}, [focused, refresh]);
};

type Client = ReturnType<typeof useSupabaseContext>;

/** Pide el directorio y lo deja también para las sugerencias del buscador. */
export const fetchDirectory = async (supabase: Client, scope: string | null) => {
	const { data, error } = await supabase.rpc("client_directory");
	if (error) return { error, businesses: null };
	const businesses = (data ?? []).map(mapBusiness);
	useHomeSearch.setState({ directory: businesses, directoryScope: scope });
	return { error: null, businesses };
};

/**
 * Negocios que ve el cliente: los calcula la base (client_directory) — activos, con catálogo y cuyo alcance incluye
 * el municipio de su dirección predeterminada. Cambiar la predeterminada (selector de dirección) recarga la lista.
 */
export const useBusinessDirectory = () => {
	const supabase = useSupabaseContext();
	const scopeKey = useAddressStore(selectScopeKey);
	const [businesses, setBusinesses] = useState<Business[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	// Sin indicador de carga: si falla, se queda lo que ya se veía.
	const load = useCallback(async () => {
		const { businesses: found, error: err } = await fetchDirectory(supabase, scopeKey);
		if (err) {
			console.error("Error cargando negocios:", err);
			setError("No se pudieron cargar los negocios. Revisa tu conexión.");
		} else {
			setError(null);
			setBusinesses(found);
		}
		setLoading(false);
	}, [supabase, scopeKey]);

	const refetch = useCallback(async () => {
		setLoading(true);
		await load();
	}, [load]);

	// Al cambiar de municipio (scopeKey, de la que depende `load`) la lista es otra.
	useEffect(() => {
		refetch();
	}, [refetch]);
	useAutoRefresh(load);

	return { businesses, loading, error, refetch };
};

/**
 * Negocios que se parecen a lo escrito (nombre, descripción, productos, servicios y secciones), por relevancia y con
 * tolerancia a errores de dedo, acentos y mayúsculas: la búsqueda la hace la base. Espera a que se deje de escribir.
 */
export const useBusinessSearch = (term: string) => {
	const supabase = useSupabaseContext();
	const [found, setFound] = useState<{ term: string; matches: Map<string, string[]>; rank: Map<string, number> }>({ term: "", matches: new Map(), rank: new Map() });
	const wanted = term.trim();

	useEffect(() => {
		if (wanted.length < 2) return;
		let cancelled = false;
		const timer = setTimeout(async () => {
			const { data, error } = await supabase.rpc("search_businesses_and_products", { p_term: wanted });
			if (cancelled) return;
			if (error) console.error("Error buscando productos:", error);
			const rows = data ?? [];
			setFound({
				term: wanted,
				// Solo los negocios que coincidieron por algo de su catálogo llevan «Tiene: …».
				matches: new Map(rows.filter((r) => r.matches.length > 0).map((r) => [r.business_id, r.matches])),
				// Posición por relevancia: la base ya los devuelve del más al menos parecido.
				rank: new Map(rows.map((r, i) => [r.business_id, i])),
			});
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [supabase, wanted]);

	const current = found.term === wanted;
	return {
		/** Por negocio, lo que coincidió. Vacío mientras llega la respuesta de lo que se está escribiendo. */
		matches: current ? found.matches : new Map<string, string[]>(),
		/** Posición de cada negocio encontrado (0 = el más relevante). */
		rank: current ? found.rank : new Map<string, number>(),
		searching: wanted.length >= 2 && !current,
	};
};

/** Un negocio por id (detalle y carrito). La base solo lo deja ver si atiende el municipio de la dirección predeterminada. */
export const useBusinessById = (businessId: string | null | undefined) => {
	const supabase = useSupabaseContext();
	const scopeKey = useAddressStore(selectScopeKey);
	const [business, setBusiness] = useState<Business | null>(null);
	const [loading, setLoading] = useState(!!businessId);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		if (!businessId) {
			setBusiness(null);
			setLoading(false);
			return;
		}
		const { data, error: err } = await supabase
			.from("businesses")
			.select(BUSINESS_COLUMNS)
			.eq("id", businessId)
			.maybeSingle();
		if (err) {
			console.error("Error cargando el negocio:", err);
			setError("No se pudo cargar el negocio. Revisa tu conexión.");
		} else {
			setError(null);
			setBusiness(data ? mapBusiness(data) : null);
		}
		setLoading(false);
	}, [supabase, businessId]);

	const refetch = useCallback(async () => {
		setLoading(!!businessId);
		await load();
	}, [load, businessId]);

	// Al cambiar de municipio (scopeKey) puede dejar de verse (o volver a verse).
	useEffect(() => {
		refetch();
	}, [refetch, scopeKey]);
	useAutoRefresh(load);

	return { business, loading, error, refetch };
};
