// `expo-secure-store` no existe en web: se usa localStorage. Las cuatro apps comparten dominio, así que cada clave
// lleva el nombre de la app para que no se pisen la sesión ni las preferencias.
import Constants from "expo-constants";

const app = Constants.expoConfig?.slug ?? "coco";
const AUTH = `coco-auth-${app}`;
/** En `sessionStorage`: con qué cuenta trabaja ESTA pestaña. */
const TAB = `coco:${app}:tab`;
const STAFF_SESSION = `coco:${app}:staff:${AUTH}-staff`;

// Negocios: el empleado que entra por `/link` guarda aparte su sesión y sus datos, así convive con la cuenta del dueño
// en otra pestaña del mismo navegador.
const isStaffTab = () => {
	if (app !== "app-business") return false;
	// La página de enlace solo da de alta empleados.
	if (window.location.pathname.replace(/\/+$/, "").endsWith("/link")) return true;
	let tab = window.sessionStorage.getItem(TAB);
	if (tab === null) {
		// Pestaña nueva: la cuenta de siempre; si no hay y sí hay un empleado enlazado, esa.
		tab = !window.localStorage.getItem(`coco:${app}:${AUTH}`) && window.localStorage.getItem(STAFF_SESSION) ? "staff" : "";
		window.sessionStorage.setItem(TAB, tab);
	}
	return tab === "staff";
};
const staff = isStaffTab();
const scoped = (key: string) => `coco:${app}:${staff ? "staff:" : ""}${key}`;

/** Deja esta pestaña como la del empleado (antes de pasar de `/link` a la app). */
export const keepStaffInTab = () => window.sessionStorage.setItem(TAB, "staff");
export const hasStaffSession = () => !!window.localStorage.getItem(STAFF_SESSION);

export const getItemAsync = async (key: string) => window.localStorage.getItem(scoped(key));
export const setItemAsync = async (key: string, value: string) => window.localStorage.setItem(scoped(key), value);
export const deleteItemAsync = async (key: string) => window.localStorage.removeItem(scoped(key));

/**
 * `storageKey` distinto por app: con él Supabase también avisa entre pestañas, y sin separarlo una app recibiría la sesión
 * de otra. `detectSessionInUrl` recoge la sesión al volver de Google.
 */
export const platformAuthOptions: { storageKey?: string; detectSessionInUrl?: boolean; flowType?: "pkce" } = {
	storageKey: staff ? `${AUTH}-staff` : AUTH,
	detectSessionInUrl: true,
	flowType: "pkce",
};
