// Canjea el código que el dueño le dio a un empleado: crea su cuenta sin correo (o, si el código es para volver a
// entrar, usa la que ya tiene) y devuelve la sesión. No pide sesión (el empleado aún no tiene): el código de un solo uso es la llave y los intentos se limitan.
import { createClient } from "npm:@supabase/supabase-js@2";

const HEADERS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const client = (key: string) =>
	createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get(key)!, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
	if (req.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
	if (req.method !== "POST") return reply({ error: "Método no permitido" }, 405);
	const body = await req.json().catch(() => null);
	const code = typeof body?.code === "string" ? body.code.slice(0, 20) : "";
	const device = typeof body?.device === "string" ? body.device.slice(0, 60) : "";
	if (!code) return reply({ error: "Escribe el código" }, 400);

	const admin = client("SUPABASE_SERVICE_ROLE_KEY");
	const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
	const claim = await admin.rpc("staff_invite_claim", { p_code: code, p_ip: ip });
	if (claim.error) return reply({ error: claim.error.message }, 429);
	if (!claim.data) return reply({ error: "El código no es válido o ya venció. Pide uno nuevo." }, 400);

	// La contraseña es de usar y tirar: solo sirve para sacar la sesión de este aparato.
	const password = `${crypto.randomUUID()}-Aa1`;
	const known: string | null = claim.data.user_id ?? null;
	// Con `known` el trabajador ya existe y vuelve a entrar; si no, es un alta.
	const account = known
		? await admin.auth.admin.updateUserById(known, { password })
		: await admin.auth.admin.createUser({
			email: `emp-${crypto.randomUUID()}@empleado.coco.invalid`,
			password,
			email_confirm: true,
			user_metadata: { name: claim.data.name, role: "business", device: true },
		});
	const user = account.data.user;
	if (account.error || !user?.email) {
		console.error("account:", account.error?.message);
		return reply({ error: "No se pudo crear el acceso. Pide un código nuevo." }, 500);
	}
	const finish = await admin.rpc("staff_invite_finish", { p_code: claim.data.code, p_user: user.id, p_device: device });
	const signed = finish.error ? null : await client("SUPABASE_ANON_KEY").auth.signInWithPassword({ email: user.email, password });
	const session = signed?.data.session;
	if (!session) {
		console.error("finish/signIn:", finish.error?.message ?? signed?.error?.message);
		// Sin sesión nadie puede usar una cuenta recién creada: no se deja suelta. La de siempre no se toca.
		if (!known) await admin.auth.admin.deleteUser(user.id);
		return reply({ error: "No se pudo crear el acceso. Pide un código nuevo." }, 500);
	}
	return reply({ access_token: session.access_token, refresh_token: session.refresh_token });
});
