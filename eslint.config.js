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
		},
	},
];
