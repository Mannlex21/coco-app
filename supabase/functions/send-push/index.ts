// Envia push via Expo Push API a todos los dispositivos de los usuarios indicados.
// La llama la base (public.send_push, con pg_net) y se protege con un secreto
// compartido, no con JWT: desplegar con --no-verify-jwt.
//
// Secretos de la funcion: PUSH_FUNCTION_SECRET (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY
// los inyecta Supabase).
import { createClient } from "npm:@supabase/supabase-js@2";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_BATCH_SIZE = 100;

interface Payload {
	user_ids: string[];
	title: string;
	body: string;
	data?: Record<string, unknown>;
}

const supabase = createClient(
	Deno.env.get("SUPABASE_URL")!,
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const isPayload = (p: any): p is Payload =>
	Array.isArray(p?.user_ids) &&
	p.user_ids.every((id: unknown) => typeof id === "string") &&
	typeof p.title === "string" &&
	typeof p.body === "string";

Deno.serve(async (req) => {
	if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
	if (req.headers.get("x-push-secret") !== Deno.env.get("PUSH_FUNCTION_SECRET")) {
		return new Response("Unauthorized", { status: 401 });
	}

	const payload = await req.json().catch(() => null);
	if (!isPayload(payload)) return new Response("Bad request", { status: 400 });

	const { data: rows, error } = await supabase
		.from("push_tokens")
		.select("token")
		.in("user_id", payload.user_ids);
	if (error) return new Response(error.message, { status: 500 });

	const isOffer = payload.data?.type === "order_offer";
	const tokens = (rows ?? []).map((r) => r.token as string);
	const dead: string[] = [];

	for (let i = 0; i < tokens.length; i += EXPO_BATCH_SIZE) {
		const batch = tokens.slice(i, i + EXPO_BATCH_SIZE);
		const res = await fetch(EXPO_PUSH_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json" },
			body: JSON.stringify(
				batch.map((to) => ({
					to,
					title: payload.title,
					body: payload.body,
					data: payload.data ?? {},
					// Las ofertas para repartidores suenan distinto: canal "offers" (Android, lo crea
					// app-driver) y archivo offer.wav empaquetado en la app (iOS).
					sound: isOffer ? "offer.wav" : "default",
					priority: "high",
					channelId: isOffer ? "offers" : "orders", // canales Android creados por la app
				})),
			),
		});
		if (!res.ok) {
			console.error("Expo push error", res.status, await res.text());
			continue;
		}
		const { data: tickets } = await res.json();
		(tickets ?? []).forEach((t: any, idx: number) => {
			if (t.status === "error" && t.details?.error === "DeviceNotRegistered") {
				dead.push(batch[idx]);
			}
		});
	}

	// Token invalido (app desinstalada): se elimina para no volver a intentarlo.
	if (dead.length > 0) await supabase.from("push_tokens").delete().in("token", dead);

	return Response.json({ sent: tokens.length - dead.length, removed: dead.length });
});
