// `expo-secure-store` no existe en web: se usa localStorage. Las cuatro apps comparten dominio, así que cada clave
// lleva el nombre de la app para que no se pisen la sesión ni las preferencias.
import Constants from "expo-constants";

const app = Constants.expoConfig?.slug ?? "coco";
const scoped = (key: string) => `coco:${app}:${key}`;

export const getItemAsync = async (key: string) => window.localStorage.getItem(scoped(key));
export const setItemAsync = async (key: string, value: string) => window.localStorage.setItem(scoped(key), value);
export const deleteItemAsync = async (key: string) => window.localStorage.removeItem(scoped(key));

/**
 * `storageKey` distinto por app: con él Supabase también avisa entre pestañas, y sin separarlo una app recibiría la sesión
 * de otra. `detectSessionInUrl` recoge la sesión al volver de Google.
 */
export const platformAuthOptions: { storageKey?: string; detectSessionInUrl?: boolean; flowType?: "pkce" } = {
	storageKey: `coco-auth-${app}`,
	detectSessionInUrl: true,
	flowType: "pkce",
};
