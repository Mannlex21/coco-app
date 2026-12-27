import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";

/**
 * Un solo número visible: «x.y.n». x.y salen de "version" en versions.json (se cambian a mano al
 * lanzar algo importante) y n es el versionCode REAL del binario instalado, que sube solo en cada
 * compilación (autoIncrement de EAS o build-apk.ps1). Así el perfil siempre coincide con Play.
 * En Expo Go el binario es el de Expo Go, por eso ahí se muestra la versión base tal cual.
 */
const base: string = Constants.expoConfig?.version ?? "dev";
/** versionCode / buildNumber instalado. 0 en web y Expo Go. */
export const APP_BUILD =
	Constants.executionEnvironment === ExecutionEnvironment.StoreClient
		? 0
		: Number(Application.nativeBuildVersion) || 0;
const [major = "1", minor = "0"] = base.split(".");

export const APP_VERSION: string = APP_BUILD > 0 ? `${major}.${minor}.${APP_BUILD}` : base;

/** «Versión 1.0.29». */
export const APP_VERSION_LABEL = `Versión ${APP_VERSION}`;
