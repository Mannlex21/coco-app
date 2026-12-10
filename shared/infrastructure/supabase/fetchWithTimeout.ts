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
		.then((res) => (url.includes("/auth/v1/") ? withDeviceClockExpiry(res) : res))
		.catch((err) => {
			if (controller.signal.aborted && !outer?.aborted) {
				throw new TypeError("Network request timed out");
			}
			throw err;
		})
		.finally(() => clearTimeout(timer));
};

/**
 * Auth devuelve `expires_at` con el reloj del servidor y supabase-js lo compara con el del teléfono.
 * Si el reloj del teléfono va adelantado más que la vida del token (1 h), cada token renovado ya
 * "nació vencido": supabase-js lo renueva sin parar hasta que Auth detecta reuso del refresh token,
 * revoca la sesión y la app vuelve al login (L-49). Sin `expires_at`, supabase-js lo calcula como
 * ahora + `expires_in` con el reloj del teléfono. El servidor sigue validando el JWT con su propio reloj.
 */
async function withDeviceClockExpiry(res: Response): Promise<Response> {
	if (!res.ok || !res.headers.get("content-type")?.includes("json")) return res;
	const text = await res.text();
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		body = null;
	}
	const session = body as { access_token?: unknown; expires_in?: unknown; expires_at?: unknown } | null;
	if (session?.access_token && typeof session.expires_in === "number" && "expires_at" in session) {
		delete session.expires_at;
		return new Response(JSON.stringify(session), { status: res.status, statusText: res.statusText, headers: res.headers });
	}
	return new Response(text, { status: res.status, statusText: res.statusText, headers: res.headers });
}
