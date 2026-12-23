// Web: no hay selector nativo; `GoogleButton` redirige a la página de Google.
export const HAS_NATIVE_GOOGLE = false;
export const nativeGoogleIdToken = async (): Promise<string | null> => "web";
