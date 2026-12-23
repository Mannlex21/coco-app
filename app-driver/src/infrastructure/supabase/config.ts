import { createClient } from "@supabase/supabase-js";
import type { Database } from "@coco/shared/core/database.types";
import * as SecureStore from "@coco/shared/native/secureStore";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@env";
import { fetchWithTimeout } from "@coco/shared/infrastructure/supabase/fetchWithTimeout";
// 1. Un adaptador para que Supabase guarde el JWT de sesión en el teléfono de forma segura
const ExpoSecureStoreAdapter = {
	getItem: (key: string) => SecureStore.getItemAsync(key),
	setItem: (key: string, value: string) =>
		SecureStore.setItemAsync(key, value),
	removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

const supabaseUrl = SUPABASE_URL;
const supabaseAnonKey = SUPABASE_ANON_KEY;

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
	auth: {
		storage: ExpoSecureStoreAdapter,
		autoRefreshToken: true,
		persistSession: true,
		detectSessionInUrl: false, // Importante para React Native
		...SecureStore.platformAuthOptions,
	},
	global: { fetch: fetchWithTimeout },
});
