// Avisos en memoria donde no hay push (Expo Go y web): lo que se «notifica» sale en el aviso superior (`DevNotificationHost`).
import { useSyncExternalStore } from "react";

export interface DevNotification {
	id: string;
	title: string;
	body: string;
	data: Record<string, unknown>;
}

const listeners = new Set<(n: DevNotification) => void>();
const responseListeners = new Set<() => void>();
let response: { notification: { request: { identifier: string; content: DevNotification } } } | null = null;

const subscribe = (listener: (n: DevNotification) => void) => {
	listeners.add(listener);
	return { remove: () => void listeners.delete(listener) };
};

/** Solo sustituto: «llega» un aviso. */
export const emitDevNotification = (n: DevNotification) => listeners.forEach((l) => l(n));
/** Solo sustituto: la persona lo tocó, como al tocar una push. */
export const openDevNotification = (n: DevNotification) => {
	response = { notification: { request: { identifier: n.id, content: n } } };
	responseListeners.forEach((l) => l());
};
export const onDevNotification = subscribe;

const granted = async () => ({ status: "granted" });
export const fakeNotifications = {
	AndroidImportance: { MAX: 5 },
	setNotificationHandler: () => {},
	setNotificationChannelAsync: async () => null,
	getPermissionsAsync: granted,
	requestPermissionsAsync: granted,
	getExpoPushTokenAsync: async () => ({ data: "" }),
	addNotificationReceivedListener: subscribe,
	useLastNotificationResponse: () =>
		useSyncExternalStore(
			(changed) => {
				responseListeners.add(changed);
				return () => void responseListeners.delete(changed);
			},
			() => response,
		),
};

/** Aviso del sistema además del de la app. Solo la web lo necesita (ver `notifications.web.ts`). */
export const listenSystemNotifications = (): (() => void) => () => {};
