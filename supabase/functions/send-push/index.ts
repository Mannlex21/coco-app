// Envia push via Expo Push API a todos los dispositivos de los usuarios indicados.
// La llama la base (public.send_push, con pg_net) y se protege con un secreto
// compartido, no con JWT: desplegar con --no-verify-jwt.
//
// Secretos de la funcion: PUSH_FUNCTION_SECRET (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY
// los inyecta Supabase). EXPO_ACCESS_TOKEN es opcional: solo si la cuenta de Expo tiene
// activada la seguridad mejorada para push.
//
// Para que lleguen a Android hacen falta DOS cosas ademas de esta funcion:
//   1. google-services.json en cada app (lo lee la compilacion), y
//   2. la clave de cuenta de servicio de FCM v1 cargada en EAS (eas credentials).
// Sin la segunda, Expo responde InvalidCredentials y se registra en los logs de esta funcion.
import { createClient } from "npm:@supabase/supabase-js@2";
import { isWebToken, sendToBrowsers } from "./webPush.ts";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const EXPO_BATCH_SIZE = 100;
// Expo conserva los recibos 24 h; se revisan pasados 15 min y se descartan al día.
const RECEIPT_MIN_AGE_MS = 15 * 60 * 1000;
const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// PostgREST recibe las listas de `in` en la dirección de la consulta: cerca de 700 valores ya la rechaza.
const IN_CHUNK = 200;
async function deleteIn(table: string, column: string, values: string[]) {
	for (let i = 0; i < values.length; i += IN_CHUNK) {
		await supabase.from(table).delete().in(column, values.slice(i, i + IN_CHUNK));
	}
}

const expoHeaders = () => ({
	"Content-Type": "application/json",
	Accept: "application/json",
	...(Deno.env.get("EXPO_ACCESS_TOKEN") ? { Authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` } : {}),
});

// Revisa los recibos de envíos anteriores: Expo avisa ahí de `DeviceNotRegistered` (app desinstalada).
// Los tokens muertos se borran de push_tokens; los recibos ya resueltos o vencidos salen de la cola.
async function settleReceipts() {
	const now = Date.now();
	const { data: pending } = await supabase
		.from("push_receipts_pending")
		.select("ticket_id, token, created_at")
		.lt("created_at", new Date(now - RECEIPT_MIN_AGE_MS).toISOString())
		.limit(1000);
	if (!pending || pending.length === 0) return;

	const settled: string[] = [];
	const dead: string[] = [];
	for (let i = 0; i < pending.length; i += 300) {
		const chunk = pending.slice(i, i + 300);
		const res = await fetch(EXPO_RECEIPTS_URL, {
			method: "POST",
			headers: expoHeaders(),
			body: JSON.stringify({ ids: chunk.map((p) => p.ticket_id) }),
		});
		if (!res.ok) {
			console.error("Expo receipts error", res.status, await res.text());
			continue;
		}
		const { data: receipts } = await res.json();
		for (const p of chunk) {
			const receipt = receipts?.[p.ticket_id];
			if (receipt) {
				settled.push(p.ticket_id);
				if (receipt.status === "error" && receipt.details?.error === "DeviceNotRegistered") dead.push(p.token);
			} else if (now - new Date(p.created_at).getTime() > RECEIPT_MAX_AGE_MS) {
				settled.push(p.ticket_id); // Expo ya no lo guarda
			}
		}
	}
	await deleteIn("push_tokens", "token", dead);
	await deleteIn("push_receipts_pending", "ticket_id", settled);
}

interface Payload {
	user_ids: string[];
	title: string;
	body: string;
	data?: Record<string, unknown>;
	app?: string | null;
}

type PushMessage = { to: string } & Record<string, unknown>;

// Expo exige que todos los mensajes de UNA petición sean del mismo proyecto (app). Una cuenta con varias
// apps (client, business, driver) tiene un token por app: mezclados, Expo rechaza TODA la petición con
// PUSH_TOO_MANY_EXPERIENCE_IDS y en `details` agrupa los tokens por proyecto. Entonces se reenvía cada
// grupo por separado. Devuelve el ticket de cada token enviado; los que no se pudieron enviar no aparecen.
async function sendToExpo(messages: PushMessage[]): Promise<Map<string, any>> {
	const out = new Map<string, any>();
	if (messages.length === 0) return out;
	const res = await fetch(EXPO_PUSH_URL, { method: "POST", headers: expoHeaders(), body: JSON.stringify(messages) });
	if (res.ok) {
		const { data: tickets } = await res.json();
		(tickets ?? []).forEach((t: any, idx: number) => out.set(messages[idx].to, t));
		return out;
	}
	const text = await res.text();
	const err = (() => {
		try {
			return JSON.parse(text)?.errors?.[0];
		} catch {
			return null;
		}
	})();
	const groups: string[][] = err?.code === "PUSH_TOO_MANY_EXPERIENCE_IDS" ? Object.values(err.details ?? {}) : [];
	if (groups.length < 2) {
		console.error("Expo push error", res.status, text);
		return out;
	}
	for (const group of groups) {
		const part = await sendToExpo(messages.filter((m) => group.includes(m.to)));
		part.forEach((t, token) => out.set(token, t));
	}
	return out;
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

	// En grupos: la lista viaja en la dirección de la consulta (falla cerca de 700) y la respuesta tope es 1000 filas.
	const rows: { token: string; tone: string | null }[] = [];
	for (let i = 0; i < payload.user_ids.length; i += IN_CHUNK) {
		let query = supabase.from("push_tokens").select("token, tone").in("user_id", payload.user_ids.slice(i, i + IN_CHUNK));
		// Solo los dispositivos de la app destino; los que aún no la registran reciben todo.
		if (payload.app && ["client", "business", "driver", "admin"].includes(payload.app)) {
			query = query.or(`app.is.null,app.eq.${payload.app}`);
		}
		const { data, error } = await query;
		if (error) return new Response(error.message, { status: 500 });
		rows.push(...data);
	}

	const isOffer = payload.data?.type === "order_offer";
	const all = rows.map((r) => r.token);
	const tokens = all.filter((t) => !isWebToken(t));
	// Tono elegido en ese teléfono: el de negocio vale para todos sus avisos; el de repartidor, para las ofertas.
	const tones = new Map(rows.map((r) => [r.token, r.tone]));
	const toneOf = (token: string) => {
		const tone = tones.get(token);
		return tone && (tone.startsWith("negocio_") || isOffer) ? tone : null;
	};
	const dead: string[] = [];

	for (let i = 0; i < tokens.length; i += EXPO_BATCH_SIZE) {
		const batch = tokens.slice(i, i + EXPO_BATCH_SIZE);
		const tickets = await sendToExpo(
			batch.map((to) => ({
				to,
				title: payload.title,
				body: payload.body,
				data: payload.data ?? {},
				// Las ofertas para repartidores suenan distinto: canal "offers" (Android, lo crea
				// app-driver) y archivo offer.wav empaquetado en la app (iOS).
				sound: toneOf(to) ? `${toneOf(to)}.wav` : isOffer ? "offer.wav" : "default",
				priority: "high",
				// Una oferta que no se entrega a tiempo ya no sirve (vence en ~90 s).
				ttl: isOffer ? 120 : 86400,
				channelId: toneOf(to) ?? (isOffer ? "offers" : "orders"), // canales Android creados por la app
				// Botones «Aceptar» y «Rechazar» (categoría que registra app-driver).
				...(isOffer && { categoryId: "order_offer" }),
			})),
		);
		const accepted: { ticket_id: string; token: string }[] = [];
		tickets.forEach((t: any, token: string) => {
			if (t.status !== "error") {
				if (t.id) accepted.push({ ticket_id: t.id, token });
				return;
			}
			if (t.details?.error === "DeviceNotRegistered") {
				dead.push(token);
			} else {
				// InvalidCredentials = falta la clave FCM v1 en EAS; MismatchSenderId = el token
				// viene de otro proyecto de Firebase (otro google-services.json).
				console.error("Expo push ticket error", t.details?.error ?? "", t.message ?? "");
			}
		});
		// El recibo definitivo llega después: se guarda el ticket para revisarlo en un envío futuro.
		if (accepted.length > 0) await supabase.from("push_receipts_pending").upsert(accepted, { onConflict: "ticket_id" });
	}

	// Token invalido (app desinstalada): se elimina para no volver a intentarlo.
	await deleteIn("push_tokens", "token", dead);

	const gone = await sendToBrowsers(
		all.filter(isWebToken),
		{ id: crypto.randomUUID(), title: payload.title, body: payload.body, data: payload.data ?? {} },
		isOffer ? 120 : 86400,
	);
	// De una en una: el JSON lleva comillas y comas que rompen el filtro `in`.
	for (const token of gone) await supabase.from("push_tokens").delete().eq("token", token);

	// La base llama a esta función de forma asíncrona (pg_net), así que esperar aquí no retrasa a nadie.
	await settleReceipts().catch((e) => console.error("settleReceipts", e));

	return Response.json({ sent: all.length - dead.length - gone.length, removed: dead.length + gone.length });
});
