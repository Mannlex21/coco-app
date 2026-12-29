// La llave de esta pantalla de cocina, guardada en el aparato (en web, localStorage).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

export interface Pairing {
	token: string;
	code: string;
	/** Negocio al que la enlazó su dueño desde este mismo aparato. */
	businessId?: string;
}

const KEY = "coco:kitchen";
/** «1» mientras este aparato está puesto como cocina: al reabrir la app vuelve ahí. */
const OPEN = "coco:kitchen:open";

export const readPairing = async (): Promise<Pairing | null> => {
	try {
		return JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null");
	} catch {
		return null;
	}
};

export const savePairing = (pairing: Pairing | null) =>
	pairing ? AsyncStorage.setItem(KEY, JSON.stringify(pairing)) : AsyncStorage.removeItem(KEY);

/** Web: cada pestaña con la cocina a la vista toma este candado, para que una pestaña nueva no se ponga también de cocina. */
const LOCK = "coco-kitchen";
const web = Platform.OS === "web";

export const isKitchenOpen = async () => {
	// La pestaña que ya era cocina lo sigue siendo al recargar.
	if (web && window.sessionStorage.getItem(OPEN) === "1") return true;
	if ((await AsyncStorage.getItem(OPEN)) !== "1") return false;
	return !(web && (await navigator.locks?.query())?.held?.some((lock) => lock.name === LOCK));
};

export const setKitchenOpen = (open: boolean) => {
	if (web) window.sessionStorage[open ? "setItem" : "removeItem"](OPEN, "1");
	return open ? AsyncStorage.setItem(OPEN, "1") : AsyncStorage.removeItem(OPEN);
};

/** Mantiene el candado hasta llamar a lo que devuelve. */
export const holdKitchenTab = () => {
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	if (web) void navigator.locks?.request(LOCK, { mode: "shared" }, () => held);
	return release;
};
