// Tarjetas guardadas de la cuenta (cliente, negocio y repartidor). Desplegar CON verificacion de JWT.
// Las guarda Mercado Pago en un "customer"; aqui no se guarda ningun dato de tarjeta. El customer siempre
// sale de la sesion, nunca de lo que mande la app.
// Acciones: list, add (con el token de un solo uso del formulario), delete y forget (al eliminar la cuenta).
// Secretos: MP_ACCESS_TOKEN y MP_PUBLIC_KEY.
import type { User } from "npm:@supabase/supabase-js@2";
import { admin, customerOf, fail, logMp, mp, savedCards, session, text } from "../_shared/mp.ts";

/** El customer de la cuenta; si no existe (o es de otras llaves) se crea o se recupera por correo. */
const ensureCustomer = async (user: User) => {
	const current = customerOf(user);
	if (current && (await mp(`/v1/customers/${current}`)).ok) return current;

	// Mercado Pago rechaza el dominio .test de las cuentas de prueba de Coco: con llaves de prueba se cambia por
	// uno reservado que si acepta.
	const testing = Deno.env.get("MP_ACCESS_TOKEN")?.startsWith("TEST-");
	const email = testing ? user.email?.replace(/\.test$/, ".example.com") : user.email;
	// Recuperar por correo solo si esta confirmado: si no, se podrian ver las tarjetas de otra persona.
	if (!email || !user.email_confirmed_at) throw new Error("Confirma tu correo para guardar tarjetas.");
	const found = await mp(`/v1/customers/search?email=${encodeURIComponent(email)}`);
	let id: string | undefined = found.ok ? (await found.json()).results?.[0]?.id : undefined;
	if (!id) {
		const res = await mp("/v1/customers", { method: "POST", body: JSON.stringify({ email }) });
		if (!res.ok) {
			await logMp("customer", res);
			throw new Error("Mercado Pago no pudo preparar tus tarjetas. Intenta más tarde.");
		}
		id = (await res.json()).id;
	}
	const { error } = await admin().auth.admin.updateUserById(user.id, { app_metadata: { mp_customer_id: id } });
	if (error) throw new Error("No se pudieron preparar tus tarjetas. Intenta más tarde.");
	return id!;
};

Deno.serve(async (req) => {
	if (req.method !== "POST") return fail("Method not allowed", 405);
	const { user } = await session(req);
	if (!user) return fail("Vuelve a iniciar sesión.", 401);
	const body = await req.json().catch(() => ({}));

	try {
		if (body?.action === "list") {
			const publicKey = Deno.env.get("MP_PUBLIC_KEY");
			if (!publicKey) return fail("Las tarjetas todavía no están disponibles.", 503);
			return Response.json({ publicKey, email: user.email, cards: await savedCards(customerOf(user)) });
		}

		if (body?.action === "add") {
			const token = text(body.token);
			if (!token) return fail("Revisa los datos de la tarjeta.", 400);
			const customer = await ensureCustomer(user);
			const res = await mp(`/v1/customers/${customer}/cards`, { method: "POST", body: JSON.stringify({ token }) });
			if (!res.ok) {
				await logMp("add card", res);
				return fail("No se pudo guardar la tarjeta. Revisa los datos o prueba con otra.", 402);
			}
			return Response.json({ ok: true });
		}

		if (body?.action === "delete") {
			const cardId = text(body.cardId);
			const customer = customerOf(user);
			if (!customer || !cardId || !/^\d+$/.test(cardId)) return fail("Tarjeta no encontrada.", 404);
			const res = await mp(`/v1/customers/${customer}/cards/${cardId}`, { method: "DELETE" });
			if (!res.ok && res.status !== 404) {
				await logMp("delete card", res);
				return fail("No se pudo quitar la tarjeta. Intenta más tarde.", 502);
			}
			return Response.json({ ok: true });
		}

		if (body?.action === "forget") {
			const customer = customerOf(user);
			for (const card of await savedCards(customer)) {
				const res = await mp(`/v1/customers/${customer}/cards/${card.id}`, { method: "DELETE" });
				if (!res.ok && res.status !== 404) throw new Error("No se pudieron borrar tus tarjetas. Intenta más tarde.");
			}
			return Response.json({ ok: true });
		}

		return fail("Acción no válida.", 400);
	} catch (error) {
		return fail(error instanceof Error ? error.message : "Intenta más tarde.", 502);
	}
});
