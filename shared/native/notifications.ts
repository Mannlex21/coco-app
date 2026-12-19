// `expo-notifications` marca error en Expo Go (no hay push). Ahí se usa un sustituto en memoria: lo que se
// «notifica» sale en el aviso superior (`DevNotificationHost`). Todo el código importa de aquí.
import { useSyncExternalStore } from "react";
import { IS_EXPO_GO } from "./expoGo";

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

/** Solo Expo Go: «llega» un aviso. */
export const emitDevNotification = (n: DevNotification) => listeners.forEach((l) => l(n));
/** Solo Expo Go: la persona lo tocó, como al tocar una push. */
export const openDevNotification = (n: DevNotification) => {
	response = { notification: { request: { identifier: n.id, content: n } } };
	responseListeners.forEach((l) => l());
};
export const onDevNotification = subscribe;

const granted = async () => ({ status: "granted" });
const fake = {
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

export const Notifications: typeof import("expo-notifications") = IS_EXPO_GO ? (fake as any) : require("expo-notifications");
