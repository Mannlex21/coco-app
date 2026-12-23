// Web: sin push. Con la app abierta llegan por tiempo real (`useDevNotificationFeed`) y, si la pestaña está escondida,
// además como notificación del navegador.
import { fakeNotifications, onDevNotification, openDevNotification } from "./notificationsStub";

export * from "./notificationsStub";

export const Notifications: typeof import("expo-notifications") = fakeNotifications as any;

export const listenSystemNotifications = () => {
	// Safari de iPhone no tiene `Notification` fuera de una app instalada.
	if (typeof Notification === "undefined") return () => {};
	// El navegador solo deja pedir el permiso después de un toque.
	const ask = () => {
		if (Notification.permission === "default") void Notification.requestPermission();
	};
	window.addEventListener("pointerdown", ask, { once: true });
	const sub = onDevNotification((n) => {
		if (!document.hidden || Notification.permission !== "granted") return;
		try {
			const shown = new Notification(n.title, { body: n.body, tag: n.id });
			shown.onclick = () => {
				window.focus();
				openDevNotification(n);
			};
		} catch {
			// Chrome de Android exige un service worker: queda solo el aviso dentro de la app.
		}
	});
	return () => {
		window.removeEventListener("pointerdown", ask);
		sub.remove();
	};
};
