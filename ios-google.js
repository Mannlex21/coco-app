// Google nativo en iOS (lo usan los app.config.js). El identificador de paquete de iOS no admite "_", por eso no
// es igual al de Android. El plugin solo se agrega con el identificador de cliente iOS configurado: sin él, la
// app de iOS compila igual y Google sigue con la página (ver shared/native/googleSignIn.ts).
exports.withIosGoogle = (config) => {
	const name = String(config.slug).replace(/^app-/, "");
	const clientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
	return {
		...config,
		ios: { bundleIdentifier: `com.mannlex21.cocoapp.${name}`, ...config.ios },
		plugins: [
			...(config.plugins ?? []),
			...(clientId
				? [["@react-native-google-signin/google-signin", { iosUrlScheme: `com.googleusercontent.apps.${clientId.replace(".apps.googleusercontent.com", "")}` }]]
				: []),
		],
	};
};
