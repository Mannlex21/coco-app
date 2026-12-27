import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const KEY = "coco.lastError";

/** Anota el último error que nadie atrapó, para adjuntarlo en «Reportar un problema». Se llama una vez al arrancar. */
export const recordErrors = () => {
	const errors = (globalThis as any).ErrorUtils;
	if (Platform.OS === "web" || !errors) return;
	const next = errors.getGlobalHandler();
	errors.setGlobalHandler((error: any, isFatal?: boolean) => {
		try {
			// Guardado inmediato: tras un error fatal la app se cierra y uno en segundo plano no alcanza.
			SecureStore.setItem(KEY, `${new Date().toISOString().slice(0, 16)} UTC · ${String(error?.message ?? error).slice(0, 300)}`);
		} catch {
			// Anotar nunca debe tapar el error original.
		}
		next(error, isFatal);
	});
};

export const readLastError = (): string | null => {
	if (Platform.OS === "web") return null;
	try {
		return SecureStore.getItem(KEY);
	} catch {
		return null;
	}
};
