// Cobro con tarjeta de un pedido o de la tarifa de un mandado. La llama app-client con la sesion del usuario (desplegar CON verificacion de JWT).
// Sin `card` devuelve la llave publica y el monto; con `card` hace el cargo. El monto sale del pedido, nunca de la app.
// Secretos: MP_ACCESS_TOKEN y MP_PUBLIC_KEY.
import { admin, customerOf, fail, logMp, mp, session, text } from "../_shared/mp.ts";
import { mpFee } from "../_shared/orderPayment.ts";

Deno.serve(async (req) => {
	if (req.method !== "POST") return fail("Method not allowed", 405);
	const { supabase, user } = await session(req);
	if (!user) return fail("Vuelve a iniciar sesión.", 401);

	const body = await req.json().catch(() => ({}));
	const orderId = text(body?.orderId);
	if (!orderId) return fail("Pedido no encontrado.", 404);
	const { data: order } = await supabase
		.from("orders")
		.select("id, client_id, kind, total, delivery_cost, status, payment_method, card_paid_at")
		.eq("id", orderId)
		.maybeSingle();
	if (!order || order.client_id !== user.id || order.payment_method !== "card") return fail("Pedido no encontrado.", 404);
	if (order.card_paid_at) return Response.json({ status: "approved" });
	// Un mandado se paga cuando ya tiene repartidor, y solo la tarifa.
	const errand = order.kind === "errand";
	if (order.status !== (errand ? "assigned" : "pending")) return fail("Este pedido ya no se puede pagar.", 409);
	const amount = Number(errand ? order.delivery_cost : order.total);

	const card = body?.card;
	if (!card) {
		const publicKey = Deno.env.get("MP_PUBLIC_KEY");
		if (!publicKey) return fail("El pago con tarjeta todavía no está disponible.", 503);
		return Response.json({ publicKey, amount, email: user.email });
	}

	const token = text(card.token);
	const method = text(card.payment_method_id);
	// Con tarjeta guardada el pagador es el customer de la sesion, no el que mande la app.
	const saved = card.payer?.type === "customer" ? customerOf(user) : null;
	const email = text(card.payer?.email);
	if (!token || !method || !(saved || email)) return fail("Revisa los datos de la tarjeta.", 400);
	if (Number(card.transaction_amount) !== amount) return fail("El total cambió. Cierra y vuelve a pagar.", 409);

	const res = await mp("/v1/payments", {
		method: "POST",
		// El token es de un solo uso: un reintento con el mismo no cobra dos veces.
		headers: { "X-Idempotency-Key": token },
		body: JSON.stringify({
			token,
			transaction_amount: amount,
			installments: 1,
			payment_method_id: method,
			issuer_id: card.issuer_id || undefined,
			payer: saved ? { type: "customer", id: saved } : { email, identification: card.payer?.identification },
			// Aprobado o rechazado al momento: un pedido no espera a un cargo en revisión.
			binary_mode: true,
			description: errand ? "Mandado Coco" : "Pedido Coco",
			external_reference: `o:${order.id}`,
			statement_descriptor: "COCO",
		}),
	});
	if (!res.ok) {
		await logMp("order payment", res);
		return fail("Mercado Pago no pudo procesar el pago. Intenta más tarde.", 502);
	}
	const payment = await res.json();
	if (payment.status !== "approved") return fail("La tarjeta fue rechazada. Revisa los datos o usa otra.", 402);

	const { data: result, error } = await admin().rpc("order_card_paid", {
		p_order: order.id,
		p_payment_id: String(payment.id),
		p_amount: amount,
		p_fee: mpFee(payment),
	});
	// Si no se pudo anotar, el webhook lo anota: el cargo ya existe.
	if (error) {
		console.error("order_card_paid", payment.id, error.message);
		return Response.json({ status: "pending" });
	}
	return Response.json({ status: result === "refunding" ? "refunding" : "approved" });
});
