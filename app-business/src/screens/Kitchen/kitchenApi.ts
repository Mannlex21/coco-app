import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@env";
import type { Database } from "@coco/shared/core/database.types";
import { fetchWithTimeout } from "@coco/shared/infrastructure/supabase/fetchWithTimeout";

/**
 * Cliente sin sesión: la pantalla de cocina se identifica solo con su llave, aunque en ese navegador alguien haya
 * iniciado sesión en la app.
 */
export const kitchenClient = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
	auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "coco-kitchen" },
	global: { fetch: fetchWithTimeout },
});
