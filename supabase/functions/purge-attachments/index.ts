// Borra los adjuntos (receta, archivo a imprimir) 7 dias despues de cerrado el pedido. La llama
// public.purge_order_attachments() (cron diario) con el mismo secreto que send-push: desplegar con
// --no-verify-jwt.
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
	const secret = Deno.env.get("PUSH_FUNCTION_SECRET");
	if (!secret || req.headers.get("x-push-secret") !== secret) return new Response("unauthorized", { status: 401 });

	const limit = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
	const { data, error } = await supabase
		.from("orders")
		.select("id, attachment_path")
		.not("attachment_path", "is", null)
		.in("status", ["delivered", "cancelled"])
		.lt("updated_at", limit)
		.limit(500);
	if (error) return new Response(error.message, { status: 500 });
	if (!data?.length) return Response.json({ purged: 0 });

	// Primero el archivo: si falla, la fila conserva la ruta y se reintenta mañana.
	const removed = await supabase.storage.from("coco-private").remove(data.map((o) => o.attachment_path!));
	if (removed.error) return new Response(removed.error.message, { status: 500 });
	const cleared = await supabase.from("orders").update({ attachment_path: null }).in("id", data.map((o) => o.id));
	if (cleared.error) return new Response(cleared.error.message, { status: 500 });
	return Response.json({ purged: data.length });
});
