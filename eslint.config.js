const expoConfig = require("eslint-config-expo/flat");
const prettier = require("eslint-config-prettier/flat");

module.exports = [
	{
		ignores: [
			"**/node_modules/**",
			"**/.expo/**",
			"**/android/**",
			"**/ios/**",
			"**/dist/**",
			"shared/core/database.types.ts",
		],
	},
	...expoConfig,
	prettier,
	{
		settings: {
			"import/resolver": { typescript: { project: ["*/tsconfig.json"] } },
		},
		rules: {
			"import/no-unresolved": "off",
			// TypeScript ya valida los exports (expo-notifications falla aquí en falso).
			"import/namespace": "off",
		},
	},
	{
		// Archivos de configuración que corren en Node.
		files: ["**/*.config.js"],
		languageOptions: {
			globals: { __dirname: "readonly", process: "readonly", require: "readonly", module: "writable" },
		},
	},
	{
		// Reglas experimentales del React Compiler: marcan patrones que hoy funcionan
		// (setState en efectos, Animated.Value en refs, Date.now en render). Se dejan como
		// aviso y se corrigen al tocar cada archivo, sin cambiar comportamiento a ciegas.
		rules: {
			"react-hooks/set-state-in-effect": "warn",
			"react-hooks/refs": "warn",
			"react-hooks/purity": "warn",
			"react-hooks/static-components": "warn",
			"react-hooks/preserve-manual-memoization": "warn",
			"react-hooks/immutability": "warn",
		},
	},
];
