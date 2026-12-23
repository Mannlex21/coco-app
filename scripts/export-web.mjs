// Compila la versión web en dist/store/<ruta>. Uso: node scripts/export-web.mjs [client business driver admin]
import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROUTES = { client: "customer", business: "business", driver: "driver", admin: "admin" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apps = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(ROUTES);

for (const app of apps) {
	const route = ROUTES[app];
	if (!route) throw new Error(`App desconocida: ${app}. Usa ${Object.keys(ROUTES).join(", ")}.`);
	const result = spawnSync(
		process.execPath,
		[path.join(root, "node_modules/expo/bin/cli"), "export", "--platform", "web", "--clear", "--output-dir", path.join(root, "dist/store", route)],
		{ cwd: path.join(root, `app-${app}`), env: { ...process.env, EXPO_WEB_BASE_PATH: `/store/${route}` }, stdio: "inherit" },
	);
	if (result.status !== 0) process.exit(result.status ?? 1);
	copyFileSync(path.join(root, "shared/web/sw.js"), path.join(root, "dist/store", route, "sw.js"));
}
