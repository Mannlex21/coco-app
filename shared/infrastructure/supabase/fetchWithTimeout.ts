/**
 * `fetch` con tiempo máximo para el cliente de Supabase.
 *
 * Con red mala o sin red el `fetch` nativo puede quedarse esperando minutos y las pantallas
 * muestran el indicador de carga para siempre. Pasado el tiempo la petición se aborta y falla
 * como cualquier error de red, así que cada pantalla muestra su mensaje y puede reintentar.
 */
const DEFAULT_TIMEOUT_MS = 20_000;
// Subir fotos y comprobantes tarda más en una red lenta.
const STORAGE_TIMEOUT_MS = 60_000;

export const fetchWithTimeout: typeof fetch = (input, init) => {
	const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
	const timeoutMs = url.includes("/storage/v1/") ? STORAGE_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	// Si quien llama ya trae su propia señal de cancelación, también la respetamos.
	const outer = init?.signal;
	if (outer) {
		if (outer.aborted) controller.abort();
		else outer.addEventListener("abort", () => controller.abort(), { once: true });
	}

	return fetch(input, { ...init, signal: controller.signal })
		.catch((err) => {
			if (controller.signal.aborted && !outer?.aborted) {
				throw new TypeError("Network request timed out");
			}
			throw err;
		})
		.finally(() => clearTimeout(timer));
};
