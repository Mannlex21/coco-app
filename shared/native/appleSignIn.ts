// Iniciar sesión con Apple (solo iOS, lo exige App Store al ofrecer Google). No existe en Expo Go: ahí la
// identificación saldría a nombre de Expo Go y Supabase la rechazaría.
import { Platform } from "react-native";
import { IS_EXPO_GO } from "./expoGo";

export const HAS_APPLE_SIGN_IN = Platform.OS === "ios" && !IS_EXPO_GO;

// Apple entrega el nombre solo la primera vez que la persona autoriza la app y no lo incluye en el token:
// se guarda aquí hasta que useSessionBootstrap lo escribe en la cuenta nueva.
let pendingName: string | null = null;
export const takeAppleName = () => {
	const name = pendingName;
	pendingName = null;
	return name;
};

/** Abre la hoja de Apple. Devuelve el token y el nonce para Supabase, o `null` si la persona la cerró. */
export const nativeAppleIdToken = async (): Promise<{ token: string; nonce: string } | null> => {
	const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
	const Crypto = require("expo-crypto") as typeof import("expo-crypto");
	// A Apple va el hash; a Supabase el original, para que un token robado no sirva dos veces.
	const nonce = Crypto.randomUUID();
	const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
	try {
		const result = await Apple.signInAsync({
			requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
			nonce: hashed,
		});
		if (!result.identityToken) throw new Error("Apple no devolvió la identificación.");
		pendingName = [result.fullName?.givenName, result.fullName?.familyName].filter(Boolean).join(" ") || null;
		return { token: result.identityToken, nonce };
	} catch (e: any) {
		if (e?.code === "ERR_REQUEST_CANCELED") return null;
		throw e;
	}
};

/** Vuelve a confirmar con Apple para obtener el código que permite revocar el acceso. `null` si se cerró la hoja. */
export const nativeAppleAuthorizationCode = async (): Promise<string | null> => {
	const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
	try {
		return (await Apple.signInAsync()).authorizationCode;
	} catch (e: any) {
		if (e?.code === "ERR_REQUEST_CANCELED") return null;
		throw e;
	}
};
