import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "@coco/shared/native/secureStore";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@env";
import { fetchWithTimeout } from "@coco/shared/infrastructure/supabase/fetchWithTimeout";

// El JWT de sesión se guarda cifrado en el teléfono.
const ExpoSecureStoreAdapter = {
	getItem: (key: string) => SecureStore.getItemAsync(key),
	setItem: (key: string, value: string) =>
		SecureStore.setItemAsync(key, value),
	removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

// Sin el tipo Database: las funciones app_admin_* no están en database.types.ts
// y toda la superficie de la app pasa por src/api/admin.ts.
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
	auth: {
		storage: ExpoSecureStoreAdapter,
		autoRefreshToken: true,
		persistSession: true,
		detectSessionInUrl: false,
		...SecureStore.platformAuthOptions,
	},
	global: { fetch: fetchWithTimeout },
});
