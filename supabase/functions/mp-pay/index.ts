// Cobro con tarjeta del adeudo con Coco (campos seguros de Mercado Pago dentro de la app).
// La llaman app-business y app-driver con la sesion del usuario (desplegar CON verificacion de JWT).
// Sin `card` devuelve la llave publica y el monto; con `card` hace el cargo. El monto lo calcula la base:
// billing_summary valida ademas que la cuenta sea de quien llama. Los datos de la tarjeta nunca pasan por
// aqui: llega el token de un solo uso que genera Mercado Pago.
// Secretos: MP_ACCESS_TOKEN y MP_PUBLIC_KEY (de la misma aplicacion de Mercado Pago).
import { admin, customerOf, fail, logMp, mp, savedCards, session, text } from "../_shared/mp.ts";

const REJECTED: Record<string, string> = {
	cc_rejected_bad_filled_security_code: "El código de seguridad no coincide.",
	cc_rejected_bad_filled_date: "La fecha de vencimiento no coincide.",
	cc_rejected_bad_filled_card_number: "Revisa el número de la tarjeta.",
	cc_rejected_insufficient_amount: "La tarjeta no tiene fondos suficientes.",
	cc_rejected_call_for_authorize: "Tu banco pide que autorices este pago. Llámale e inténtalo de nuevo.",
	cc_rejected_card_disabled: "La tarjeta está desactivada. Llama a tu banco.",
};

Deno.serve(async (req) => {
	if (req.method !== "POST") return fail("Method not allowed", 405);
	const { supabase, user } = await session(req);
	if (!user) return fail("Vuelve a iniciar sesión.", 401);

	// El admin lo apaga desde Cobranza (billing_card).
	const { data: setting } = await supabase.from("platform_settings").select("value").eq("key", "billing_card").maybeSingle();
	if (Number(setting?.value) === 0) return fail("Por ahora el adeudo no se paga con tarjeta. Sube tu comprobante.", 409);

	const body = await req.json().catch(() => ({}));
	const businessId = typeof body?.businessId === "string" ? body.businessId : null;
	const { data: summary, error } = await supabase.rpc("billing_summary", businessId ? { p_business: businessId } : {});
	if (error) return fail(error.message, 400);
	const balance = Number(summary?.balance);
	if (!(balance > 0)) return fail("No tienes adeudo por pagar.", 400);

	const card = body?.card;
	if (!card) {
		const publicKey = Deno.env.get("MP_PUBLIC_KEY");
		if (!publicKey) return fail("El pago con tarjeta todavía no está disponible. Sube tu comprobante.", 503);
		const customerId = customerOf(user);
		// Si las tarjetas no se pueden consultar, igual se puede pagar capturando una.
		const cardIds = (await savedCards(customerId).catch(() => [])).map((c) => c.id);
		return Response.json({ publicKey, amount: balance, email: user.email, customerId: cardIds.length ? customerId : null, cardIds });
	}

	const token = text(card.token);
	const method = text(card.payment_method_id);
	// Con tarjeta guardada el pagador es el customer de la sesion, no el que mande la app.
	const saved = card.payer?.type === "customer" ? customerOf(user) : null;
	const email = text(card.payer?.email);
	if (!token || !method || !(saved || email)) return fail("Revisa los datos de la tarjeta.", 400);
	// Se cobra lo mismo que se le mostro: si el saldo cambio mientras capturaba, se vuelve a empezar.
	if (Number(card.transaction_amount) !== balance) return fail("Tu saldo cambió. Cierra y vuelve a pagar.", 409);

	const account = businessId ? `b:${businessId}` : `d:${user.id}`;
	const res = await mp("/v1/payments", {
		method: "POST",
		// El token es de un solo uso: un reintento con el mismo no cobra dos veces.
		headers: { "X-Idempotency-Key": token },
		body: JSON.stringify({
			token,
			transaction_amount: balance,
			installments: 1,
			// Aprobado o rechazado al momento: con un cargo «en revisión» el adeudo sigue y se podría pagar dos veces.
			binary_mode: true,
			payment_method_id: method,
			issuer_id: card.issuer_id || undefined,
			payer: saved ? { type: "customer", id: saved } : { email, identification: card.payer?.identification },
			description: "Cuota Coco",
			external_reference: account,
			statement_descriptor: "COCO",
		}),
	});
	if (!res.ok) {
		await logMp("payment", res);
		return fail("Mercado Pago no pudo procesar el pago. Intenta más tarde o sube tu comprobante.", 502);
	}
	const payment = await res.json();

	if (payment.status === "approved") {
		// Se abona de una vez para que no se vea el adeudo (ni se pague doble) mientras llega el webhook.
		// El mismo payment_id no se abona dos veces; si esto falla, el webhook lo registra.
		const { error: creditError } = await admin().rpc("billing_gateway_payment", {
			p_payment_id: String(payment.id),
			p_business: businessId,
			p_driver: businessId ? null : user.id,
			p_amount: balance,
			p_reversed: false,
		});
		if (creditError) console.error("billing_gateway_payment", payment.id, creditError.message);
		return Response.json({ status: "approved" });
	}
	if (payment.status === "in_process" || payment.status === "pending") return Response.json({ status: "pending" });
	return fail(REJECTED[payment.status_detail] ?? "El banco rechazó el pago. Prueba con otra tarjeta.", 402);
});
