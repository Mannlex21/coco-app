// Pruebas de lógica pura (utilidades y store). No arrancan React Native.
module.exports = {
	testEnvironment: "node",
	testMatch: ["<rootDir>/src/**/__tests__/**/*.test.ts"],
	transform: { "^.+\.tsx?$": "babel-jest" },
	moduleNameMapper: {
		"^@/(.*)$": "<rootDir>/src/$1",
		"^@coco/shared/(.*)$": "<rootDir>/../shared/$1",
	},
};
