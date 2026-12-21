// Versión de cada app. "version" es el número visible (se cambia a mano al lanzar algo importante) y
// "builds.<app>" lo sube build-apk.ps1 en cada compilación (es también el versionCode de Android).
// app.config.js solo toma "version" (x.y); el build lo lee la app del binario: ver shared/config/version.ts.
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "versions.json");

/** slug de Expo ("app-client") o nombre de la app ("client") -> { version, build, iosBuild } */
// "iosBuilds.<app>" es el número de build de iOS: lo sube scripts/ios-release.sh antes de cada subida.
exports.versionFor = (slugOrName) => {
	const name = String(slugOrName).replace(/^app-/, "");
	try {
		const { version, builds, iosBuilds } = JSON.parse(fs.readFileSync(FILE, "utf8"));
		return { version: version ?? "1.0.0", build: Number(builds?.[name]) || 0, iosBuild: Number(iosBuilds?.[name]) || 1 };
	} catch {
		return { version: "1.0.0", build: 0, iosBuild: 1 };
	}
};
