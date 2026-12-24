// Enlace compartible de Coco: https://<proyecto>.supabase.co/functions/v1/open-link?to=business/<id>
// Redirige (302) a la app si está instalada (Android) y, si no, a la web de Coco. Sin JWT: desplegar con --no-verify-jwt.
// Android: intent:// abre app-clientes (esquema coco-client) y, si no existe, cae en browser_fallback_url.

const WEB_URL = Deno.env.get("WEB_URL") ?? "https://coco.mannlex21.dev/store/customer";
// Cuando la app esté publicada en Google Play, fijar el secreto PLAY_URL para mandar ahí a los Android sin la app.
const PLAY_URL = Deno.env.get("PLAY_URL");
const PLAY_PACKAGE = Deno.env.get("PLAY_PACKAGE") ?? "com.mannlex21.coco_app.client";

// Solo rutas que la app sabe abrir: business/<uuid> y product/<uuid>/<uuid>.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const VALID = new RegExp(`^(business/${UUID}|product/${UUID}/${UUID})$`, "i");

Deno.serve((req) => {
	const to = new URL(req.url).searchParams.get("to") ?? "";
	const path = VALID.test(to) ? to : "";
	const web = `${WEB_URL}/${path}`;
	const location =
		path && /android/i.test(req.headers.get("user-agent") ?? "")
			? `intent://${path}#Intent;scheme=coco-client;package=${PLAY_PACKAGE};S.browser_fallback_url=${encodeURIComponent(PLAY_URL ?? web)};end`
			: web;
	return new Response(null, { status: 302, headers: { Location: location } });
});
