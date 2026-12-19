import Constants from "expo-constants";

/**
 * Solo al desarrollar dentro de Expo Go: ahí faltan librerías nativas y se usan los sustitutos de `shared/native`.
 * En cualquier build es `false`. (Expo Go se reconoce porque solo él trae `expoGoConfig`.)
 */
export const IS_EXPO_GO = __DEV__ && !!Constants.expoGoConfig;
