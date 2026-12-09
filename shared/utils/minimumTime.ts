/**
 * Espera a `task` y, si terminó antes de `ms`, completa el tiempo restante. Sirve para que una animación
 * de carga (CocoLoader) se vea un instante en vez de parpadear cuando la respuesta es rápida.
 * Si `task` falla, el error se propaga de inmediato.
 */
export const withMinimumTime = async <T>(task: Promise<T>, ms: number): Promise<T> => {
	const startedAt = Date.now();
	const result = await task;
	const remaining = ms - (Date.now() - startedAt);
	if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, remaining));
	return result;
};
