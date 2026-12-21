// Revoca el acceso de Sign in with Apple al eliminar la cuenta (lo exige App Store). Desplegar CON verificacion
// de JWT. La app pide a Apple un codigo nuevo y aqui se canjea y revoca: no se guarda ningun token.
// Secretos: APPLE_TEAM_ID, APPLE_KEY_ID y APPLE_PRIVATE_KEY (contenido del .p8).
import { revokeApple } from "../_shared/apple.ts";
import { fail, session } from "../_shared/mp.ts";

const CLIENT_IDS = ["client", "business", "driver", "admin"].map((app) => `com.mannlex21.cocoapp.${app}`);

Deno.serve(async (req) => {
	if (req.method !== "POST") return fail("Method not allowed", 405);
	const { user } = await session(req);
	if (!user) return fail("Vuelve a iniciar sesión.", 401);

	const body = await req.json().catch(() => ({}));
	const code = typeof body?.code === "string" && body.code.length <= 1000 ? body.code : "";
	const clientId = CLIENT_IDS.find((id) => id === body?.clientId);
	const identity = user.identities?.find((i) => i.provider === "apple");
	const subject = identity?.identity_data?.sub;
	if (!code || !clientId || !subject) return fail("Solicitud no válida.", 400);

	const key = {
		teamId: Deno.env.get("APPLE_TEAM_ID") ?? "",
		keyId: Deno.env.get("APPLE_KEY_ID") ?? "",
		privateKey: Deno.env.get("APPLE_PRIVATE_KEY") ?? "",
	};
	if (!key.teamId || !key.keyId || !key.privateKey) {
		console.error("apple-revoke: faltan secretos APPLE_*");
		return fail("Apple no está configurado.", 503);
	}

	try {
		await revokeApple(key, clientId, code, subject);
		return Response.json({ ok: true });
	} catch (error) {
		console.error("apple-revoke:", (error as Error).message);
		return fail("No se pudo revocar el acceso de Apple.", 502);
	}
});
