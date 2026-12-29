// Aviso de Mercado Pago. Sin JWT (desplegar con --no-verify-jwt): se autentica con la firma x-signature
// y ademas no confia en el cuerpo: consulta el pago en la API de Mercado Pago y abona lo que ella diga.
// Se configura en el panel de Mercado Pago (Webhooks), no con notification_url, para que llegue firmado.
// Secretos: MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";
import { mpFee } from "../_shared/orderPayment.ts";
import { externalAccount, validSignature } from "./mp.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
	if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
	const url = new URL(req.url);
	const body = await req.json().catch(() => null);
	const dataId = url.searchParams.get("data.id") ?? String(body?.data?.id ?? "");

	const signed = await validSignature(
		Deno.env.get("MP_WEBHOOK_SECRET") ?? "",
		req.headers.get("x-signature") ?? "",
		req.headers.get("x-request-id") ?? "",
		dataId,
	);
	if (!signed) return new Response("Unauthorized", { status: 401 });

	// Otros eventos (ordenes, etc.): se aceptan para que Mercado Pago no los reintente.
	const type = url.searchParams.get("type") ?? body?.type;
	if (type !== "payment" || !/^\d+$/.test(dataId)) return new Response("ignored");

	const res = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
		headers: { Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}` },
	});
	// La simulacion del panel manda un id que no existe.
	if (res.status === 404) return new Response("ignored");
	if (!res.ok) {
		console.error("Mercado Pago payment", res.status, await res.text());
		return new Response("retry", { status: 502 });
	}
	const payment = await res.json();

	const reversed = payment.status === "refunded" || payment.status === "charged_back";

	// Pago de un pedido («o:<id>»). Cubre el aviso que la app no alcanzó a anotar.
	const order = /^o:([0-9a-f-]{36})$/.exec(String(payment.external_reference ?? ""))?.[1];
	if (order) {
		if (payment.currency_id !== "MXN") return new Response("ignored");
		let failure: { message: string } | null = null;
		if (payment.status === "charged_back") {
			// Contracargo: la base decide quién responde (solo cobra sola con «settled»).
			({ error: failure } = await supabase.rpc("card_chargeback", {
				p_payment_id: dataId,
				p_detail: String(payment.status_detail ?? ""),
			}));
		} else if (reversed) {
			({ error: failure } = await supabase
				.from("order_payments")
				.update({ status: "refunded", updated_at: new Date().toISOString() })
				.eq("mp_payment_id", dataId));
		} else if (payment.status === "approved") {
			({ error: failure } = await supabase.rpc("order_card_paid", {
				p_order: order,
				p_payment_id: dataId,
				p_amount: Math.round(Number(payment.transaction_amount) * 100) / 100,
				p_fee: mpFee(payment),
			}));
			// Una devolución parcial deja el pago «approved»: se anota y la base avisa a los administradores.
			const partial = Math.round(Number(payment.transaction_amount_refunded ?? 0) * 100) / 100;
			if (!failure && partial > 0) {
				({ error: failure } = await supabase
					.from("order_payments")
					.update({ refunded_amount: partial, updated_at: new Date().toISOString() })
					.eq("mp_payment_id", dataId)
					.eq("status", "approved"));
			}
		}
		if (failure) {
			console.error("order payment", dataId, failure.message);
			return new Response("retry", { status: 500 });
		}
		return new Response("ok");
	}

	const account = externalAccount(payment.external_reference);
	if (!account || payment.currency_id !== "MXN" || (payment.status !== "approved" && !reversed)) {
		return new Response("ignored");
	}

	const { error } = await supabase.rpc("billing_gateway_payment", {
		p_payment_id: dataId,
		p_business: account.business,
		p_driver: account.driver,
		p_amount: Math.round(Number(payment.transaction_amount) * 100) / 100,
		p_reversed: reversed,
		// Devolución parcial: el pago sigue «approved» y la base vuelve a cobrar lo devuelto.
		p_refunded: Math.round(Number(payment.transaction_amount_refunded ?? 0) * 100) / 100,
	});
	if (error) {
		console.error("billing_gateway_payment", dataId, error.message);
		return new Response("retry", { status: 500 });
	}
	return new Response("ok");
});
