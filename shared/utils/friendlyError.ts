/**
 * Mensajes de error pensados para la persona usuaria: nunca texto interno (nombre del host del backend,
 * trazas de Java o JS, códigos de Postgres). Los mensajes que escriben nuestras funciones SQL
 * (RAISE EXCEPTION '...', ya en español) pasan tal cual.
 */

export const NETWORK_ERROR_MESSAGE = "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
export const GENERIC_ERROR_MESSAGE = "Ocurrió un error inesperado. Inténtalo de nuevo.";

// Fallos de red que producen fetch (iOS/Android), React Native y supabase-js.
const NETWORK_PATTERN =
	/fetch failed|network request failed|networkerror|failed to fetch|unknownhost|unable to resolve host|no address associated|timed? ?out|timeout|econn|enotfound|socket|software caused connection abort|connection (?:was )?(?:lost|reset|refused)|load failed|offline/i;

// Texto técnico que no debe verse: errores de motores y de JS, o códigos de Postgres/PostgREST.
const INTERNAL_PATTERN =
	/^(?:error: )?(?:typeerror|referenceerror|syntaxerror|rangeerror)\b|\bundefined is not|\bnull is not|cannot read propert|is not a function|json parse|\bpgrst\d+|\bduplicate key value|violates (?:check|foreign key|not-null|unique)|invalid input syntax|\bsqlstate\b|\bat [\w.<>]+ \(|supabase\.co|row-level security|permission denied|json object requested|\bjwt\b/i;

/** Traduce un mensaje de error a uno apto para mostrarse. */
export const friendlyMessage = (message?: string | null, fallback = GENERIC_ERROR_MESSAGE): string => {
	const text = (message ?? "").trim();
	if (!text) return fallback;
	if (NETWORK_PATTERN.test(text)) return NETWORK_ERROR_MESSAGE;
	if (INTERNAL_PATTERN.test(text)) return fallback;
	return text;
};

/** Igual que friendlyMessage pero recibe el error tal cual lo lanzó la librería. */
export const friendlyError = (err: unknown, fallback = GENERIC_ERROR_MESSAGE): string =>
	friendlyMessage(typeof err === "string" ? err : (err as { message?: string } | null)?.message, fallback);

/** ¿Falló por la red (sin señal, tiempo agotado)? En ese caso la petición pudo haber llegado al servidor. */
export const isNetworkError = (err: unknown): boolean =>
	NETWORK_PATTERN.test(typeof err === "string" ? err : ((err as { message?: string } | null)?.message ?? ""));
