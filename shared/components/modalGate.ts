import { Platform } from "react-native";

/**
 * iOS no puede presentar un modal mientras otro se está quitando: la presentación se pierde y la ventana que queda
 * bloquea todos los toques (la pantalla «se traba»). Pasa al encadenar hojas, diálogos y menús (Más opciones →
 * «¿Seguro?» → motivo), así que todo modal de la app (`AnimatedModal`, `GatedModal`) se registra aquí y uno que se
 * abre espera a que los que se están cerrando terminen de irse.
 */
export interface Presence {
	/** Lo que pide la pantalla. */
	visible: boolean;
	/** La ventana nativa está puesta. */
	mounted: boolean;
	/** Ya salió de React pero iOS aún no confirma que quitó su ventana. */
	dismissing: boolean;
	/** Velo de carga: se va a cerrar solo y nada puede presentarse encima, así que los demás esperan a que se quite. */
	blocking?: boolean;
}

const presences = new Map<symbol, Presence>();
const waiting = new Set<() => void>();
/** Si iOS no avisa (onDismiss), pasado este tiempo se da por quitado. */
export const DISMISS_FALLBACK_MS = 600;

export const track = (id: symbol, presence: Presence) => void presences.set(id, presence);

export const forget = (id: symbol) => {
	presences.delete(id);
	notify();
};

/** Hay otro modal cerrándose o un velo de carga puesto (o este mismo, si se reabre antes de que iOS lo suelte). */
export const closingElsewhere = (me: symbol) =>
	Platform.OS === "ios" &&
	[...presences].some(([id, p]) => (id === me ? p.dismissing : (!p.visible || p.blocking) && (p.mounted || p.dismissing)));

/** Corre `retry` cuando termine de cerrarse algún modal; devuelve cómo dejar de esperar. */
export const waitForClosing = (retry: () => void) => {
	waiting.add(retry);
	return () => void waiting.delete(retry);
};

export const notify = () => waiting.forEach((retry) => retry());

/** Marca el modal como «cerrándose» hasta que iOS confirme (`onDismiss`) o pase el plazo. */
export const startDismissing = (presence: Presence, onDone: () => void) => {
	presence.dismissing = Platform.OS === "ios";
	if (presence.dismissing) setTimeout(onDone, DISMISS_FALLBACK_MS);
};

export const finishDismissing = (presence: Presence) => {
	if (!presence.dismissing) return;
	presence.dismissing = false;
	// Un instante para que UIKit termine de soltar la ventana.
	setTimeout(notify, 30);
};
