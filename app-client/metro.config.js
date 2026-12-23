const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

// Permite que Metro vea fuera de la carpeta de la app
config.watchFolders = [workspaceRoot];

config.resolver.nodeModulesPaths = [
	path.resolve(projectRoot, "node_modules"),
	path.resolve(workspaceRoot, "node_modules"),
];

// Web: `pdf-lib` trae tslib 1.x, cuya entrada ESM queda sin `default` en Metro y la app no arranca.
config.resolver.resolveRequest = (context, moduleName, platform) =>
	platform === "web" && moduleName === "tslib"
		? { type: "sourceFile", filePath: require.resolve("tslib/tslib.es6.js") }
		: context.resolveRequest(context, moduleName, platform);

module.exports = config;
