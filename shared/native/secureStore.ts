// Almacén seguro del teléfono. En web lo sustituye `secureStore.web.ts`: importar siempre de aquí.
export { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";

/** Ajustes de sesión de Supabase propios de la plataforma; en el teléfono, los de siempre. */
export const platformAuthOptions = {};
