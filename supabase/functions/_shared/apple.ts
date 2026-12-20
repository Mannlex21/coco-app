// Sign in with Apple del lado del servidor: firma el "client secret" y revoca el acceso.
// Sin dependencias (solo fetch y WebCrypto) para poder probarlo tambien con Node.

export type AppleKey = { teamId: string; keyId: string; privateKey: string };

const base64url = (data: Uint8Array | string) => {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** JWT ES256 con la llave .p8, que Apple pide como client_secret. Vive 5 minutos. */
export const appleClientSecret = async (key: AppleKey, clientId: string, now = Math.floor(Date.now() / 1000)) => {
	const pem = key.privateKey.replace(/-----[^-]+-----|\\n|\s/g, "");
	const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
	const signingKey = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
	const head = base64url(JSON.stringify({ alg: "ES256", kid: key.keyId }));
	const body = base64url(
		JSON.stringify({ iss: key.teamId, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: clientId }),
	);
	const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, new TextEncoder().encode(`${head}.${body}`));
	return `${head}.${body}.${base64url(new Uint8Array(signature))}`;
};

/** El `sub` (identificador de la persona en Apple) de un id_token que acaba de entregar Apple. */
const subjectOf = (idToken: string): string =>
	JSON.parse(atob(idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;

/** Canjea el codigo de autorizacion y revoca el token. `subject` debe ser el Apple ID ligado a la cuenta. */
export const revokeApple = async (key: AppleKey, clientId: string, code: string, subject: string) => {
	const secret = await appleClientSecret(key, clientId);
	const post = (path: string, params: Record<string, string>) =>
		fetch(`https://appleid.apple.com/auth/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...params }),
		});

	const exchange = await post("token", { grant_type: "authorization_code", code });
	if (!exchange.ok) throw new Error(`token ${exchange.status}: ${await exchange.text()}`);
	const tokens = await exchange.json();
	if (subjectOf(tokens.id_token) !== subject) throw new Error("El codigo es de otro Apple ID.");

	const revoke = await post("revoke", { token: tokens.refresh_token, token_type_hint: "refresh_token" });
	if (!revoke.ok) throw new Error(`revoke ${revoke.status}: ${await revoke.text()}`);
};
