// Navegadores: su «token» es la suscripción en JSON (migración 19300). Necesita los secretos VAPID_PUBLIC_KEY y
// VAPID_PRIVATE_KEY; sin ellos no se envía nada a navegadores.
import webpush from "npm:web-push@3";

const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
if (publicKey && privateKey) webpush.setVapidDetails("https://coco.mannlex21.dev", publicKey, privateKey);

export const isWebToken = (token: string) => token.startsWith("{");

/** Devuelve las suscripciones que ya no existen, para borrarlas. */
export async function sendToBrowsers(tokens: string[], message: Record<string, unknown>, ttl: number): Promise<string[]> {
	if (tokens.length === 0) return [];
	if (!publicKey || !privateKey) {
		console.error("Web push: faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY");
		return [];
	}
	const dead: string[] = [];
	await Promise.all(
		tokens.map(async (token) => {
			try {
				await webpush.sendNotification(JSON.parse(token), JSON.stringify(message), { TTL: ttl, urgency: "high" });
			} catch (e: any) {
				// 404 / 410: la persona quitó el permiso o borró los datos del navegador.
				if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(token);
				else console.error("Web push error", e?.statusCode ?? "", e?.body ?? e?.message ?? "");
			}
		}),
	);
	return dead;
}
