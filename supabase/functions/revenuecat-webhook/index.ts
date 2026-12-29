// Compras y reembolsos de saldo para anuncios (App Store y Google Play, vía RevenueCat). Desplegar con --no-verify-jwt
// y el secreto REVENUECAT_WEBHOOK_AUTH: el mismo valor del encabezado Authorization del webhook en RevenueCat.
import { createClient } from "npm:@supabase/supabase-js@2";
import { storeEvent } from "./event.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
	const secret = Deno.env.get("REVENUECAT_WEBHOOK_AUTH");
	if (!secret || req.headers.get("authorization") !== secret) return new Response("unauthorized", { status: 401 });

	const payload = await req.json().catch(() => null);
	if (!payload) return new Response("bad request", { status: 400 });
	const found = storeEvent(payload, Deno.env.get("REVENUECAT_ALLOW_SANDBOX") === "true");
	if (!found) return new Response("ignored");

	const { data, error } = await supabase.rpc("ad_store_event", {
		p_business: found.business,
		p_type: found.type,
		p_transaction: found.transaction,
		p_amount: found.amount,
	});
	// Con error o con la compra aún sin anotar, RevenueCat vuelve a intentar.
	if (error) {
		console.error("No se pudo anotar la compra:", error.message);
		return new Response("error", { status: 500 });
	}
	return new Response(data as string, { status: data === "missing" ? 409 : 200 });
});
