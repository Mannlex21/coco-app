// Service worker de los avisos web. Lo copia scripts/export-web.mjs a la raíz de cada app.
self.addEventListener("push", (event) => {
	const message = event.data?.json();
	if (!message) return;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: "window" });
			// Con la app a la vista ya sale el aviso de arriba. Safari retira el permiso si una push no muestra nada.
			const safari = /^((?!chrome|android).)*safari/i.test(self.navigator.userAgent);
			if (!safari && windows.some((w) => w.url.startsWith(self.registration.scope) && w.visibilityState === "visible")) return;
			await self.registration.showNotification(message.title, { body: message.body, tag: message.id, data: message });
		})(),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const message = event.notification.data;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
			const open = windows.find((w) => w.url.startsWith(self.registration.scope));
			if (!open) return self.clients.openWindow(`${self.registration.scope}?push=${encodeURIComponent(JSON.stringify(message))}`);
			await open.focus();
			open.postMessage({ push: message });
		})(),
	);
});
