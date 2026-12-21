import * as Application from "expo-application";

/**
 * Solo dentro de Expo Go: ahí faltan librerías nativas y se usan los sustitutos de `shared/native`. En cualquier
 * build propio es `false`, también en el de desarrollo. Se reconoce por el identificador del binario:
 * `Constants.expoGoConfig` no sirve, porque el servidor de desarrollo lo manda igual a un build propio.
 */
export const IS_EXPO_GO = Application.applicationId?.toLowerCase() === "host.exp.exponent";
