// Los archivos que existen los sirve Cloudflare sin pasar por aquí. Lo demás es una ruta de la app (al recargar o al volver
// de Google): se responde con su index.html.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const app = url.pathname.match(/^\/store\/(customer|business|driver|admin)(\/|$)/)?.[1];
		// Un archivo que falta (p. ej. de una publicación anterior) es un 404, no la página.
		if (!app || /\/(_expo|assets)\//.test(url.pathname)) return new Response("No encontrado", { status: 404 });
		url.pathname = `/store/${app}/`;
		return env.ASSETS.fetch(new Request(url, request));
	},
};
