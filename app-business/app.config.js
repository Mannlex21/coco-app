// Envuelve app.json. google-services.json (Firebase, necesario para las notificaciones push en
// Android) no está en git: en EAS Build llega como variable de archivo (GOOGLE_SERVICES_JSON) y en
// local se toma del archivo junto a este. Si no existe ninguno, la app compila sin push y
// basta con agregarlo para activarlo: no hay que cambiar código.
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
	const local = path.join(__dirname, "google-services.json");
	const googleServicesFile =
		process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? local : undefined);
	return {
		...config,
		android: { ...config.android, googleServicesFile },
	};
};
