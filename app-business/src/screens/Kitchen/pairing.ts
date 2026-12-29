// La llave de esta pantalla de cocina, guardada en el aparato (en web, localStorage).
import AsyncStorage from "@react-native-async-storage/async-storage";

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

export const isKitchenOpen = async () => (await AsyncStorage.getItem(OPEN)) === "1";
export const setKitchenOpen = (open: boolean) => (open ? AsyncStorage.setItem(OPEN, "1") : AsyncStorage.removeItem(OPEN));
