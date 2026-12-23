// Web: con la app abierta los avisos llegan por tiempo real (`useDevNotificationFeed`); con la pestaña cerrada o escondida,
// por Web Push. El «token» que se registra es la suscripción del navegador en JSON.
import { fakeNotifications, openDevNotification } from "./notificationsStub";

export * from "./notificationsStub";

const BASE = process.env.EXPO_BASE_URL ?? "";
const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/**
 * Falso en desarrollo (el service worker solo se publica al exportar), sin HTTPS y en Safari de iPhone fuera de una app
 * instalada.
 */
export const PUSH_SUPPORTED =
	!__DEV__ && !!VAPID_PUBLIC_KEY && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const permission = () => ({ status: Notification.permission === "default" ? "undetermined" : Notification.permission });

export const Notifications: typeof import("expo-notifications") = {
	...fakeNotifications,
	getPermissionsAsync: async () => permission(),
	// El navegador solo deja pedir el permiso después de un toque.
	requestPermissionsAsync: () =>
		new Promise((resolve) => {
			if (Notification.permission !== "default") return resolve(permission());
			window.addEventListener("click", () => void Notification.requestPermission().then(() => resolve(permission())), {
				once: true,
			});
		}),
	getExpoPushTokenAsync: async () => {
		await navigator.serviceWorker.register(`${BASE}/sw.js`);
		const registration = await navigator.serviceWorker.ready;
		const subscription =
			(await registration.pushManager.getSubscription()) ??
			(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY }));
		return { data: JSON.stringify(subscription) };
	},
} as any;

// Toque en una notificación: con la app abierta llega como mensaje; al abrirla, en la dirección.
if (PUSH_SUPPORTED) {
	navigator.serviceWorker.addEventListener("message", (event) => event.data?.push && openDevNotification(event.data.push));
	const url = new URL(window.location.href);
	const opened = url.searchParams.get("push");
	if (opened) {
		url.searchParams.delete("push");
		window.history.replaceState(null, "", url);
		try {
			openDevNotification(JSON.parse(opened));
		} catch {
			// Dirección alterada: se ignora.
		}
	}
}
