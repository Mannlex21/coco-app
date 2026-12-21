import { useEffect, useRef } from "react";

const DELAY_MS = 300;

/**
 * Busca mientras se escribe: llama a `search` cuando `term` cambia y se deja de escribir un momento (al vaciar el
 * campo, enseguida). No hace nada al abrir la pantalla; ahí manda la carga normal de la lista.
 */
export const useDebouncedSearch = (term: string, search: () => void) => {
	const latest = useRef(search);
	latest.current = search;
	const previous = useRef(term);

	useEffect(() => {
		if (previous.current === term) return;
		previous.current = term;
		const timer = setTimeout(() => latest.current(), term.trim() ? DELAY_MS : 0);
		return () => clearTimeout(timer);
	}, [term]);
};
