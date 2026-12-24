// Web: cada pantalla tiene su dirección, así funcionan «atrás», recargar y los enlaces directos.
import { Platform } from "react-native";
import { getPathFromState, getStateFromPath, type LinkingOptions } from "@react-navigation/native";

export interface WebRoutes {
	/** Pestañas: nombre → ruta. La primera pestaña lleva "" (la raíz de la app). */
	tabs: Record<string, string>;
	/** Pantallas del stack raíz: nombre → ruta. */
	screens: Record<string, string>;
	/** Parámetros que son objetos pero la pantalla sabe vivir sin ellos (los vuelve a cargar con sus ids). */
	optional?: Record<string, string[]>;
}

/** Subruta donde se publica la app (`experiments.baseUrl`); vacía al desarrollar. */
const BASE = process.env.EXPO_BASE_URL ?? "";

const fitsInUrl = (value: unknown) => value == null || (typeof value !== "object" && typeof value !== "function");

/**
 * Las pantallas que reciben datos o funciones de la anterior no se pueden reconstruir desde una dirección: se quedan
 * con la de la pantalla de abajo. «Atrás» funciona igual y al recargar se vuelve a ella.
 */
const addressable = (state: any, optional: Record<string, string[]>): any => {
	const fits = (route: any) =>
		Object.entries(route.params ?? {}).every(([key, value]) => fitsInUrl(value) || optional[route.name]?.includes(key));
	let index: number = state.index ?? state.routes.length - 1;
	while (index > 0 && !state.routes[index].state && !fits(state.routes[index])) index--;
	const route = state.routes[index];
	// Un navegador anidado repite en `params` a dónde se pidió ir: manda su estado, no eso.
	const params = route.state
		? undefined
		: route.params && Object.fromEntries(Object.entries(route.params).filter(([, value]) => fitsInUrl(value)));
	return {
		...state,
		index,
		routes: [
			...state.routes.slice(0, index),
			{ ...route, params, state: route.state && addressable(route.state, optional) },
		],
	};
};

export const webPaths = ({ tabs, screens, optional = {} }: WebRoutes) => {
	// `initialRouteName`: al abrir un enlace directo quedan las pestañas debajo, para que «atrás» tenga a dónde ir.
	const config: any = { initialRouteName: "Tabs", screens: { Tabs: { path: "", screens: tabs }, ...screens } };
	return {
		config,
		getPathFromState: (state: any) => BASE + getPathFromState(addressable(state, optional), config),
		getStateFromPath: (path: string) =>
			getStateFromPath(path.startsWith(BASE) ? path.slice(BASE.length) || "/" : path, config),
	};
};

/** `linking` para `NavigationContainer`; en iOS y Android no cambia nada. */
export const webLinking = (routes: WebRoutes): LinkingOptions<any> | undefined =>
	Platform.OS === "web" ? { prefixes: [], ...webPaths(routes) } : undefined;
