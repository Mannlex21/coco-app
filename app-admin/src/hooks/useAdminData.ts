import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { PAGE_SIZE } from "@/api/admin";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

const messageOf = (e: unknown) =>
	e instanceof Error ? friendlyMessage(e.message) : "No se pudo cargar la información.";

/**
 * Carga un dato (resumen, detalle, ingresos…). Vuelve a pedirlo cada vez que la pantalla
 * recupera el foco, así lo que se cambió en una pantalla hija se ve al regresar.
 */
export function useAdminData<T>(fetcher: () => Promise<T>, deps: unknown[]) {
	const [data, setData] = useState<T | null>(null);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const seq = useRef(0);
	const fetchRef = useRef(fetcher);
	fetchRef.current = fetcher;

	const load = useCallback(async (mode: "first" | "silent" | "pull") => {
		const id = ++seq.current;
		if (mode === "first") setLoading(true);
		if (mode === "pull") setRefreshing(true);
		try {
			const result = await fetchRef.current();
			if (id !== seq.current) return;
			setData(result);
			setError(null);
		} catch (e) {
			if (id === seq.current) setError(messageOf(e));
		} finally {
			if (id === seq.current) {
				setLoading(false);
				setRefreshing(false);
			}
		}
	}, []);

	// Cambian los filtros: se vuelve a cargar mostrando el indicador.
	useEffect(() => {
		load("first");
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps);

	// Vuelve el foco: recarga en silencio.
	const first = useRef(true);
	useFocusEffect(
		useCallback(() => {
			if (first.current) {
				first.current = false;
				return;
			}
			load("silent");
		}, [load]),
	);

	return {
		data,
		loading,
		refreshing,
		error,
		reload: () => load("silent"),
		refresh: () => load("pull"),
	};
}

/** Lista paginada (30 en 30) con búsqueda/filtros que viven en `deps`. */
export function usePagedList<T>(fetchPage: (offset: number) => Promise<T[]>, deps: unknown[]) {
	const [items, setItems] = useState<T[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const seq = useRef(0);
	const fetchRef = useRef(fetchPage);
	fetchRef.current = fetchPage;
	const count = useRef(0);

	const load = useCallback(async (mode: "first" | "silent" | "pull") => {
		const id = ++seq.current;
		if (mode === "first") setLoading(true);
		if (mode === "pull") setRefreshing(true);
		try {
			// En silencio se recarga hasta donde ya había llegado el usuario.
			const pages = mode === "silent" ? Math.max(1, Math.ceil(count.current / PAGE_SIZE)) : 1;
			let all: T[] = [];
			let more = true;
			for (let p = 0; p < pages && more; p++) {
				const page = await fetchRef.current(p * PAGE_SIZE);
				all = all.concat(page);
				more = page.length === PAGE_SIZE;
			}
			if (id !== seq.current) return;
			count.current = all.length;
			setItems(all);
			setHasMore(more);
			setError(null);
		} catch (e) {
			if (id === seq.current) setError(messageOf(e));
		} finally {
			if (id === seq.current) {
				setLoading(false);
				setRefreshing(false);
			}
		}
	}, []);

	useEffect(() => {
		count.current = 0;
		load("first");
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps);

	const first = useRef(true);
	useFocusEffect(
		useCallback(() => {
			if (first.current) {
				first.current = false;
				return;
			}
			load("silent");
		}, [load]),
	);

	const loadMore = useCallback(async () => {
		if (loading || loadingMore || refreshing || !hasMore) return;
		const id = seq.current;
		setLoadingMore(true);
		try {
			const page = await fetchRef.current(count.current);
			if (id !== seq.current) return;
			count.current += page.length;
			setItems((prev) => prev.concat(page));
			setHasMore(page.length === PAGE_SIZE);
		} catch (e) {
			if (id === seq.current) setError(messageOf(e));
		} finally {
			setLoadingMore(false);
		}
	}, [loading, loadingMore, refreshing, hasMore]);

	return {
		items,
		loading,
		refreshing,
		loadingMore,
		hasMore,
		error,
		reload: () => load("silent"),
		refresh: () => load("pull"),
		loadMore,
	};
}

/** Retrasa un valor (búsqueda) para no consultar en cada tecla. */
export function useDebounced<T>(value: T, ms = 400) {
	const [v, setV] = useState(value);
	useEffect(() => {
		const t = setTimeout(() => setV(value), ms);
		return () => clearTimeout(t);
	}, [value, ms]);
	return v;
}
