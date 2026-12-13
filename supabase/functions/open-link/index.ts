// Enlace compartible de Coco: https://<proyecto>.supabase.co/functions/v1/open-link?to=business/<id>
// Redirige (302) a la app si está instalada y, si no, a Google Play. Sin JWT: desplegar con --no-verify-jwt.
// Android: intent:// abre app-clientes (esquema coco-client) y, si no existe, cae en browser_fallback_url.
// Otras plataformas: directo a la tienda.
//
// PROVISIONAL: la app aún no está en Google Play. PLAY_URL apunta a una ficha ficticia; cambiar PLAY_PACKAGE
// y PLAY_URL cuando se publique (o fijar los secretos PLAY_PACKAGE / PLAY_URL de la función).
const PLAY_PACKAGE = Deno.env.get("PLAY_PACKAGE") ?? "com.mannlex21.coco_app.client";
const PLAY_URL = Deno.env.get("PLAY_URL") ?? `https://play.google.com/store/apps/details?id=com.example.coco_placeholder`;

// Solo rutas que la app sabe abrir: business/<uuid> y product/<uuid>/<uuid>.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const VALID = new RegExp(`^(business/${UUID}|product/${UUID}/${UUID})$`, "i");

Deno.serve((req) => {
	const to = new URL(req.url).searchParams.get("to") ?? "";
	const isAndroid = /android/i.test(req.headers.get("user-agent") ?? "");
	let location = PLAY_URL;
	if (VALID.test(to) && isAndroid) {
		location =
			`intent://${to}#Intent;scheme=coco-client;package=${PLAY_PACKAGE};` +
			`S.browser_fallback_url=${encodeURIComponent(PLAY_URL)};end`;
	}
	return new Response(null, { status: 302, headers: { Location: location } });
});
