// Limpieza diaria del almacenamiento: los adjuntos (receta, archivo a imprimir) 7 dias despues de cerrado el pedido,
// tanto el del pedido como los de cada renglón, y los archivos que ningún dato usa ya (public.orphan_files). La llama
// public.purge_order_attachments() (cron diario) con el mismo secreto que send-push: desplegar con --no-verify-jwt.
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CLOSED = ["delivered", "cancelled"];

Deno.serve(async (req) => {
	const secret = Deno.env.get("PUSH_FUNCTION_SECRET");
	if (!secret || req.headers.get("x-push-secret") !== secret) return new Response("unauthorized", { status: 401 });

	const limit = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
	const [orders, items] = await Promise.all([
		supabase
			.from("orders")
			.select("id, attachment_path")
			.not("attachment_path", "is", null)
			.in("status", CLOSED)
			.lt("updated_at", limit)
			.limit(200), // los ids viajan en la dirección al limpiar las filas
		supabase
			.from("order_items")
			.select("id, attachment_paths, orders!inner(status, updated_at)")
			.neq("attachment_paths", "{}")
			.in("orders.status", CLOSED)
			.lt("orders.updated_at", limit)
			.limit(200), // los ids viajan en la dirección al limpiar las filas
	]);
	const failed = orders.error ?? items.error;
	if (failed) return new Response(failed.message, { status: 500 });
	const paths = [
		...new Set([
			...orders.data!.map((o) => o.attachment_path as string),
			...items.data!.flatMap((i) => i.attachment_paths as string[]),
		]),
	];
	if (paths.length) {
		// Primero el archivo: si falla, la fila conserva la ruta y se reintenta mañana.
		const removed = await supabase.storage.from("coco-private").remove(paths);
		if (removed.error) return new Response(removed.error.message, { status: 500 });
		// Los renglones antes que los pedidos: tocar el pedido mueve su updated_at.
		if (items.data!.length) {
			const cleared = await supabase.from("order_items").update({ attachment_paths: [] }).in("id", items.data!.map((i) => i.id));
			if (cleared.error) return new Response(cleared.error.message, { status: 500 });
		}
		if (orders.data!.length) {
			const cleared = await supabase.from("orders").update({ attachment_path: null }).in("id", orders.data!.map((o) => o.id));
			if (cleared.error) return new Response(cleared.error.message, { status: 500 });
		}
	}

	// Foto reemplazada, producto o cuenta borrados, subida que no se guardó.
	const orphans = await supabase.rpc("orphan_files");
	if (orphans.error) return new Response(orphans.error.message, { status: 500 });
	const found = orphans.data as { bucket: string; path: string }[];
	for (const bucket of ["coco-media", "coco-private"]) {
		const names = found.filter((f) => f.bucket === bucket).map((f) => f.path);
		if (!names.length) continue;
		const { error } = await supabase.storage.from(bucket).remove(names);
		if (error) return new Response(error.message, { status: 500 });
	}
	return Response.json({ purged: paths.length, orphans: found.length });
});
