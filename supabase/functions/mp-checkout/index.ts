// Crea el cobro de Mercado Pago (Checkout Pro) por el adeudo completo con Coco y devuelve su liga.
// La llaman app-business y app-driver con la sesion del usuario (desplegar CON verificacion de JWT).
// El monto lo calcula la base: billing_summary valida ademas que la cuenta sea de quien llama.
// Secreto: MP_ACCESS_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";

const fail = (message: string, status: number) => Response.json({ error: message }, { status });

Deno.serve(async (req) => {
	if (req.method !== "POST") return fail("Method not allowed", 405);
	const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
		global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
	});
	const { data: auth } = await supabase.auth.getUser(req.headers.get("Authorization")?.replace("Bearer ", ""));
	if (!auth.user) return fail("Vuelve a iniciar sesión.", 401);

	const body = await req.json().catch(() => ({}));
	const businessId = typeof body?.businessId === "string" ? body.businessId : null;
	const { data: summary, error } = await supabase.rpc("billing_summary", businessId ? { p_business: businessId } : {});
	if (error) return fail(error.message, 400);
	const balance = Number(summary?.balance);
	if (!(balance > 0)) return fail("No tienes adeudo por pagar.", 400);

	const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			items: [{ title: "Cuota Coco", quantity: 1, unit_price: balance, currency_id: "MXN" }],
			external_reference: businessId ? `b:${businessId}` : `d:${auth.user.id}`,
			statement_descriptor: "COCO",
		}),
	});
	if (!res.ok) {
		console.error("Mercado Pago preference", res.status, await res.text());
		return fail("Mercado Pago no pudo crear el cobro. Intenta más tarde o sube tu comprobante.", 502);
	}
	const preference = await res.json();
	return Response.json({ url: preference.init_point });
});
