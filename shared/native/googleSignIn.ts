// Inicio de sesión nativo de Google (Android: selector de cuentas; iOS: la hoja del SDK de Google). No existe en
// Expo Go: ahí, o sin los identificadores configurados, `GoogleButton` sigue con la página web.
import { Platform } from "react-native";
import { IS_EXPO_GO } from "./expoGo";

/** Identificador de cliente «Aplicación web» de Google Cloud, el mismo que usa Supabase. */
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
/** Identificador de cliente «iOS» (uno por app). Con él, `ios-google.js` agrega además el plugin al compilar. */
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";

export const HAS_NATIVE_GOOGLE = !IS_EXPO_GO && !!WEB_CLIENT_ID && (Platform.OS === "android" || (Platform.OS === "ios" && !!IOS_CLIENT_ID));

/**
 * Abre el selector. Devuelve el token de identidad, `null` si la persona lo cerró o `"web"` si el teléfono no
 * tiene Google Play (hay que seguir con la página). Solo con `HAS_NATIVE_GOOGLE`.
 */
export const nativeGoogleIdToken = async (): Promise<string | null> => {
	const { GoogleSignin, statusCodes } = require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");
	GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, ...(IOS_CLIENT_ID && { iosClientId: IOS_CLIENT_ID }) });
	try {
		await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
		// Sin esto entraría con la última cuenta sin preguntar.
		await GoogleSignin.signOut();
		const result = await GoogleSignin.signIn();
		if (result.type !== "success") return null;
		if (!result.data.idToken) throw new Error("Google no devolvió la identificación.");
		return result.data.idToken;
	} catch (e: any) {
		if (e?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return "web";
		// Código 10: el paquete o la huella SHA-1 de esta app no están registrados en Google Cloud.
		if (String(e?.code) === "10") throw new Error("Esta app aún no está registrada en Google (huella SHA-1).");
		throw e;
	}
};
