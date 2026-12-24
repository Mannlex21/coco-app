// Devuelve a la tarjeta los pagos marcados `refund_pending`. La llama la base (pg_net). Sin JWT
// (desplegar con --no-verify-jwt): se autentica con el mismo secreto que send-push.
// Secretos: MP_ACCESS_TOKEN y PUSH_FUNCTION_SECRET.
import { admin, fail, mp } from "../_shared/mp.ts";

Deno.serve(async (req) => {
	const secret = Deno.env.get("PUSH_FUNCTION_SECRET");
	if (req.method !== "POST" || !secret || req.headers.get("x-push-secret") !== secret) return fail("Unauthorized", 401);

	const db = admin();
	const { data: rows, error } = await db
		.from("order_payments")
		.select("mp_payment_id, updated_at")
		.eq("status", "refund_pending")
		.limit(50);
	if (error) return fail(error.message, 500);

	for (const { mp_payment_id, updated_at } of rows ?? []) {
		// La misma llave mientras siga pendiente: repetir la petición no devuelve dos veces. Reintentar desde admin
		// cambia `updated_at` y con él la llave.
		const res = await mp(`/v1/payments/${mp_payment_id}/refunds`, {
			method: "POST",
			headers: { "X-Idempotency-Key": `refund-${mp_payment_id}-${Date.parse(updated_at)}` },
			body: "{}",
		});
		const detail = res.ok ? null : (await res.text()).slice(0, 500);
		if (detail) console.error("refund", mp_payment_id, res.status, detail);
		// Error pasajero (servidor, demasiadas peticiones o llave vencida): se queda pendiente y el cron lo reintenta.
		if (!res.ok && (res.status >= 500 || res.status === 429 || res.status === 401)) continue;
		await db
			.from("order_payments")
			.update({ status: res.ok ? "refunded" : "refund_failed", error: detail, updated_at: new Date().toISOString() })
			.eq("mp_payment_id", mp_payment_id)
			.eq("status", "refund_pending");
	}
	return Response.json({ ok: true });
});
