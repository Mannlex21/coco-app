import Constants from "expo-constants";

/** Versión visible y número de build de la app (los fija versions.json mediante app.config.js). */
export const APP_VERSION: string = Constants.expoConfig?.version ?? "dev";
export const APP_BUILD: number = Number((Constants.expoConfig?.extra as { build?: number } | undefined)?.build) || 0;

/** "Versión 1.0.0 (build 7)"; sin número de build (desarrollo) solo "Versión 1.0.0". */
export const APP_VERSION_LABEL = `Versión ${APP_VERSION}${APP_BUILD > 0 ? ` (build ${APP_BUILD})` : ""}`;
