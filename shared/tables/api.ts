import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Llama una función de la base y lanza su mensaje (ya viene en español). */
export const call = async <T = void>(supabase: SupabaseClient<any>, fn: string, args: Record<string, unknown>): Promise<T> => {
	const { data, error } = await supabase.rpc(fn, args);
	if (error) throw new Error(error.message);
	return data as T;
};

/** Identificador de un envío: si la red reintenta, la base no duplica la comanda. */
export const requestId = () =>
	"xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/** Vuelve a pedir `load` cada `ms` mientras `active` (sin tiempo real: igual que la pantalla de cocina). */
export const useLive = <T>(load: (() => Promise<T>) | null, ms = 5000, active = true) => {
	const [data, setData] = useState<T | null>(null);
	const [error, setError] = useState<string | null>(null);
	const latest = useRef(load);
	latest.current = load;
	const turn = useRef(0);
	const reload = useCallback(async () => {
		const mine = ++turn.current;
		try {
			const next = await latest.current?.();
			// Una respuesta vieja no pisa a una más nueva.
			if (mine !== turn.current) return;
			setData(next ?? null);
			setError(null);
		} catch (e) {
			if (mine === turn.current) setError(e instanceof Error ? e.message : "No se pudo cargar");
		}
	}, []);
	const enabled = !!load && active;
	useEffect(() => {
		if (!enabled) return;
		reload();
		const timer = setInterval(reload, ms);
		return () => clearInterval(timer);
	}, [enabled, ms, reload]);
	return { data, error, reload };
};
