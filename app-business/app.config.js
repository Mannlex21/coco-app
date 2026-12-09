// Envuelve app.json. google-services.json (Firebase, necesario para las notificaciones push en
// Android) no está en git: en EAS Build llega como variable de archivo (GOOGLE_SERVICES_JSON) y en
// local se toma del archivo junto a este. Si no existe ninguno, la app compila sin push y
// basta con agregarlo para activarlo: no hay que cambiar código.
// La versión y el número de build salen de versions.json (raíz del monorepo).
const fs = require("fs");
const path = require("path");
const { versionFor } = require("../app-version");

module.exports = ({ config }) => {
	const local = path.join(__dirname, "google-services.json");
	const googleServicesFile =
		process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? local : undefined);
	const { version, build } = versionFor(config.slug);
	return {
		...config,
		version,
		android: { ...config.android, googleServicesFile, ...(build > 0 ? { versionCode: build } : {}) },
		extra: { ...config.extra, build },
	};
};
