// Android: la actividad principal en «singleTop» (Expo la genera en «singleTask»). Con «singleTask», si el
// dueño sale a otra app a autorizar el pago del saldo (banco, SMS) y regresa, Android cierra la hoja de
// Google Play y la compra queda cancelada. Recomendación de RevenueCat. En iOS no hace nada.
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = (config) =>
	withAndroidManifest(config, (c) => {
		const main = c.modResults.manifest.application?.[0]?.activity?.find(
			(a) => a.$["android:name"] === ".MainActivity",
		);
		if (!main)
			throw new Error(
				"withSingleTop: no se encontró .MainActivity en el AndroidManifest",
			);
		main.$["android:launchMode"] = "singleTop";
		return c;
	});
