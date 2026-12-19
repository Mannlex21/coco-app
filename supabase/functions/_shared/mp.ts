// Lo comun de las funciones de Mercado Pago que llama la app.
import { createClient, type User } from "npm:@supabase/supabase-js@2";

export const fail = (message: string, status: number) => Response.json({ error: message }, { status });
export const text = (value: unknown) => (typeof value === "string" && value.length <= 200 ? value : undefined);

/** Cliente de Supabase con la sesion de quien llama, y su usuario (null si la sesion no sirve). */
export const session = async (req: Request) => {
	const authorization = req.headers.get("Authorization") ?? "";
	const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
		global: { headers: { Authorization: authorization } },
	});
	const { data } = await supabase.auth.getUser(authorization.replace("Bearer ", ""));
	return { supabase, user: data.user };
};

export const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

export const mp = (path: string, init: RequestInit = {}) =>
	fetch(`https://api.mercadopago.com${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`,
			"Content-Type": "application/json",
			...init.headers,
		},
	});

export const logMp = async (what: string, res: Response) => {
	// Solo el tipo de cada llave (TEST o APP_USR), para detectar credenciales mezcladas.
	const kind = (name: string) => (Deno.env.get(name) ?? "").split("-")[0].slice(0, 7);
	console.error("Mercado Pago", what, res.status, await res.text(), "token", kind("MP_ACCESS_TOKEN"), "public", kind("MP_PUBLIC_KEY"));
};

/** El cliente de Mercado Pago de la cuenta. Va en app_metadata: el usuario no lo puede cambiar. */
export const customerOf = (user: User): string | null => user.app_metadata?.mp_customer_id ?? null;

export interface SavedCard {
	id: string;
	brand: string;
	lastFour: string;
	month: number;
	year: number;
	method: string;
	holder: string | null;
}

const BRANDS: Record<string, string> = {
	visa: "Visa",
	debvisa: "Visa débito",
	master: "Mastercard",
	debmaster: "Mastercard débito",
	amex: "American Express",
};

/** Tarjetas guardadas. Un cliente que ya no existe (se cambiaron las llaves) cuenta como sin tarjetas. */
export const savedCards = async (customerId: string | null): Promise<SavedCard[]> => {
	if (!customerId) return [];
	const res = await mp(`/v1/customers/${customerId}/cards`);
	if (res.status === 404) return [];
	if (!res.ok) {
		await logMp("cards", res);
		throw new Error("No se pudieron consultar tus tarjetas. Intenta más tarde.");
	}
	return (await res.json()).map((c: any) => ({
		id: String(c.id),
		brand: BRANDS[c.payment_method?.id] ?? "Tarjeta",
		lastFour: c.last_four_digits,
		month: c.expiration_month,
		year: c.expiration_year,
		method: c.payment_method?.id,
		holder: c.cardholder?.name ?? null,
	}));
};
