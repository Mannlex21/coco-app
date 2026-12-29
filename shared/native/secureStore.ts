// Almacén seguro del teléfono. En web lo sustituye `secureStore.web.ts`: importar siempre de aquí.
export { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";

/** En el teléfono no hay pestañas: una sola cuenta. */
export const keepStaffInTab = () => {};
export const hasStaffSession = () => false;

/** Ajustes de sesión de Supabase propios de la plataforma; en el teléfono, los de siempre. */
export const platformAuthOptions = {};
