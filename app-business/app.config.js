// Envuelve app.json. google-services.json (Firebase, necesario para las notificaciones push en
// Android) no está en git: en EAS Build llega como variable de archivo (GOOGLE_SERVICES_JSON) y en
// local se toma del archivo junto a este. Si no existe ninguno, la app compila sin push y
// basta con agregarlo para activarlo: no hay que cambiar código.
// La versión base (x.y) sale de versions.json (raíz del monorepo). El build (versionCode) lo fija EAS (autoIncrement)
// o build-apk.ps1, y la app lo lee del binario instalado: ver shared/config/version.ts.
const fs = require("fs");
const path = require("path");
const { versionFor } = require("../app-version");
const { withIosGoogle } = require("../ios-google");

module.exports = ({ config }) => {
	const local = path.join(__dirname, "google-services.json");
	const googleServicesFile =
		process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? local : undefined);
	const { version, iosBuild } = versionFor(config.slug);
	return withIosGoogle({
		...config,
		version,
		// Solo al exportar la web (scripts/export-web.mjs).
		...(process.env.EXPO_WEB_BASE_PATH && { experiments: { ...config.experiments, baseUrl: process.env.EXPO_WEB_BASE_PATH } }),
		android: { ...config.android, googleServicesFile },
		ios: { ...config.ios, buildNumber: String(iosBuild) },
	});
};
