/**
 * Concordancia singular/plural en español.
 * `plural(1, "negocio")` → "negocio"; `plural(2, "negocio")` → "negocios".
 * Cuando el plural no sale de añadir "s"/"es" (calificación → calificaciones) se pasa explícito.
 */
export const plural = (n: number, one: string, many?: string): string => {
	if (n === 1) return one;
	if (many) return many;
	return /[aeiouáéíóú]$/i.test(one) ? `${one}s` : `${one}es`;
};

/** "1 negocio", "3 negocios". */
export const countOf = (n: number, one: string, many?: string): string => `${n} ${plural(n, one, many)}`;
