// Envuelve app.json. google-services.json no está en git, así que en EAS Build
// llega como variable de archivo (GOOGLE_SERVICES_JSON); en local se usa el archivo.
module.exports = ({ config }) => ({
	...config,
	android: {
		...config.android,
		googleServicesFile:
			process.env.GOOGLE_SERVICES_JSON ?? config.android.googleServicesFile,
	},
});
